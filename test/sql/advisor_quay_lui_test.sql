-- SPEC-029: sau khi chạy tệp quay lui, mọi dấu vết và ma trận quyền phải trở về như đầu.
select pg_temp.dau_vet('ql');
insert into _t select count(*) = 0, 'quay lui: dau vet luoc do khop ban dau: ' || coalesce(string_agg(k || ' [' || coalesce(a.v,'-') || '] => [' || coalesce(b.v,'-') || ']', '; '), '0')
  from (select * from _v where pha = 'truoc') a full join (select * from _v where pha = 'ql') b using (k) where a.v is distinct from b.v;
select pg_temp.do_quyen('ql');
insert into _t select count(*) = 0, 'quay lui: ma tran quyen khop ban dau: ' || coalesce(string_agg(concat_ws(' ', vai, bang, viec, a.kq, '->', b.kq), '; '), '0')
  from (select * from _q where pha = 'truoc') a full join (select * from _q where pha = 'ql') b using (vai, bang, viec) where a.kq is distinct from b.kq;
insert into _t select count(*) = 22, 'du so muc kiem (chong bo sot am tham): ' || count(*) from _t;
