-- Kiểm tra phía SERVER cho ahp_submissions (không tin dữ liệu client):
--  * ma trận vuông, khớp số tiêu chí, đường chéo = 1, nghịch đảo a_ij*a_ji = 1, giá trị trong [1/9, 9]
--  * TÍNH LẠI trọng số, λmax, CI, CR trên server (ghi đè giá trị client gửi)
--  * từ chối nếu CR > 0,10 (ma trận n >= 3)
create or replace function public.validate_ahp_submission()
returns trigger language plpgsql as $$
declare
  n int; i int; j int; v numeric; vt numeric; s numeric; lam numeric := 0; ci numeric; ri numeric; cr numeric;
  ris numeric[] := array[0,0,0.58,0.9,1.12,1.24,1.32,1.41,1.45,1.49,1.51];
  cs numeric[] := '{}'; w numeric[] := '{}';
begin
  if jsonb_typeof(new.matrix) <> 'array' or jsonb_typeof(new.items) <> 'array' then
    raise exception 'AHP: matrix/items phai la mang';
  end if;
  n := jsonb_array_length(new.matrix);
  if n < 2 or n > 15 or n <> jsonb_array_length(new.items) then
    raise exception 'AHP: ma tran khong khop so tieu chi (n=%)', n;
  end if;
  -- mỗi item phải là object có ma_tieu_chi không rỗng, không trùng
  if exists (
    select 1 from jsonb_array_elements(new.items) e
    where jsonb_typeof(e) <> 'object' or coalesce(e->>'ma_tieu_chi','') = ''
  ) or (
    select count(distinct e->>'ma_tieu_chi') from jsonb_array_elements(new.items) e
  ) <> n then
    raise exception 'AHP: items thieu/trung ma_tieu_chi';
  end if;
  for i in 0..n-1 loop
    if jsonb_array_length(new.matrix->i) <> n then raise exception 'AHP: ma tran khong vuong'; end if;
    cs[i+1] := 0;
  end loop;
  for i in 0..n-1 loop
    for j in 0..n-1 loop
      v := (new.matrix->i->>j)::numeric;
      vt := (new.matrix->j->>i)::numeric;
      if v is null or vt is null or v < (1.0/9 - 1e-6) or v > 9 + 1e-6 then
        raise exception 'AHP: gia tri ngoai thang Saaty tai (%,%)', i, j;
      end if;
      if i = j and abs(v - 1) > 1e-9 then raise exception 'AHP: duong cheo phai bang 1'; end if;
      if abs(v * vt - 1) > 1e-6 then raise exception 'AHP: khong nghich dao tai (%,%)', i, j; end if;
      cs[j+1] := cs[j+1] + v;
    end loop;
  end loop;
  for i in 0..n-1 loop
    s := 0;
    for j in 0..n-1 loop s := s + (new.matrix->i->>j)::numeric / cs[j+1]; end loop;
    w[i+1] := s / n;
  end loop;
  for i in 0..n-1 loop
    s := 0;
    for j in 0..n-1 loop s := s + (new.matrix->i->>j)::numeric * w[j+1]; end loop;
    lam := lam + s / w[i+1];
  end loop;
  lam := lam / n;
  ci := (lam - n) / (n - 1);
  ri := case when n <= 2 then 0 else ris[least(n, 11)] end;
  cr := case when ri = 0 then 0 else ci / ri end;
  if cr > 0.1 + 1e-9 then
    raise exception 'AHP: CR=% vuot nguong 0,10', round(cr, 4);
  end if;
  new.weights := to_jsonb(w);
  new.lambda_max := lam; new.ci := ci; new.cr := cr;
  return new;
end $$;

drop trigger if exists trg_validate_ahp on public.ahp_submissions;
create trigger trg_validate_ahp before insert or update on public.ahp_submissions
  for each row execute function public.validate_ahp_submission();
