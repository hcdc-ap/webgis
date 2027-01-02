* SPEC-036 (5.4): người thứ hai tính lại kết quả kiểm chứng 2026 bằng Stata, từ tệp CSV do webapp xuất ra.
* Cần Stata 17 trở lên (nptrend, carmitage). Cách chạy, trong Stata:   do kiem_chung_2026.do "kiem_chung_2026_2027-08-01.csv"
* Mỗi dòng in: tên chỉ số, số của webapp, số của Stata, kết luận. Lệch tối đa cho phép 0,001.
* Không tính lại bằng Stata: khoảng bootstrap (bộ sinh số ngẫu nhiên khác nhau). p chính xác của xu hướng được cộng trực tiếp từ mọi bảng có cùng tổng biên.
version 17
args tep
if `"`tep'"' == "" {
    display as error "Thiếu tên tệp CSV."
    exit 198
}
set more off

* 1. Đọc phần đầu tệp: các dòng "# kq.<chỉ số>,<giá trị>"; tìm dòng tên cột
tempname f
file open `f' using `"`tep'"', read text
file read `f' dong
local d 1
local dau 0
while r(eof) == 0 & `dau' == 0 {
    if substr(`"`macval(dong)'"', 1, 8) == "ma_diem," local dau `d'
    else if substr(`"`macval(dong)'"', 1, 5) == "# kq." {
        local p = strpos(`"`macval(dong)'"', ",")
        local ten = substr(`"`macval(dong)'"', 6, `p' - 6)
        local gt = substr(`"`macval(dong)'"', `p' + 1, .)
        if inlist("`ten'", "chinh.n", "chinh.n_khong_dat", "chinh.auc", "chinh.ci95_hm.0", "chinh.ci95_hm.1") | inlist("`ten'", "phu.so_sanh_nhom.p", "phu.xu_huong.z", "phu.xu_huong.p_xap_xi", "phu.xu_huong.p_chinh_xac", "phu.mann_whitney.p_xap_xi", "phu.mann_whitney.p_chinh_xac") ///
            | inlist("`ten'", "phu.youden.nguong", "phu.youden.do_nhay", "phu.youden.do_dac_hieu", "phu.top20.ty_le", "phu.top20.ci95.0", "phu.top20.ci95.1") {
            local w_`=strtoname(subinstr("`ten'", ".", "_", .))' = real("`gt'")
        }
    }
    file read `f' dong
    local ++d
}
file close `f'
if `dau' == 0 {
    display as error "Tệp không phải do webapp xuất để tính lại (không thấy dòng ma_diem)."
    exit 459
}

capture program drop sosanh
program define sosanh
    args ten web stata
    global NC_SO = $NC_SO + 1
    if missing(`web') & missing(`stata') {
        display as text %-34s "`ten'" "  cả hai không có"
        exit
    }
    local dat = !missing(`web') & !missing(`stata') & abs(`web' - `stata') <= 0.001
    if !`dat' global NC_LECH = $NC_LECH + 1
    display as text %-34s "`ten'" as result %12.6f (`web') %12.6f (`stata') "  " cond(`dat', "khớp", "LỆCH")
end
global NC_SO 0
global NC_LECH 0
* giá trị không có trong tệp thì coi là thiếu
foreach v in chinh_n chinh_n_khong_dat chinh_auc chinh_ci95_hm_0 chinh_ci95_hm_1 phu_so_sanh_nhom_p phu_xu_huong_z phu_xu_huong_p_xap_xi phu_xu_huong_p_chinh_xac phu_mann_whitney_p_xap_xi phu_mann_whitney_p_chinh_xac phu_youden_nguong phu_youden_do_nhay phu_youden_do_dac_hieu phu_top20_ty_le phu_top20_ci95_0 phu_top20_ci95_1 {
    if "`w_`v''" == "" local w_`v' = .
}

* 2. Đọc bảng điểm: đủ điều kiện = có kết cục định kỳ, có R_NC, không phải Mức 3
import delimited using `"`tep'"', clear varnames(`dau') rowrange(`=`dau' + 1':) stringcols(_all) encoding("UTF-8") bindquotes(strict)
foreach v in r_nc khong_dat muc_dinh_vi {
    destring `v', replace force   // NA thành thiếu; destring giữ kiểu double
}
keep if !missing(r_nc, khong_dat) & muc_dinh_vi != 3
generate byte nhom3 = cond(nhom == "Thấp", 1, cond(nhom == "Trung bình", 2, cond(nhom == "Cao", 3, .)))
quietly count
local n = r(N)
quietly count if khong_dat == 1
local k = r(N)
sosanh "n" `w_chinh_n' `n'
sosanh "số không đạt" `w_chinh_n_khong_dat' `k'
if `k' == 0 | `k' == `n' {
    display as text "Chỉ có một loại kết cục: không có chỉ số nào khác để so."
    exit
}

* 3. AUC và khoảng Hanley–McNeil trên thang logit
quietly roctab khong_dat r_nc, hanley
local auc = r(area)
sosanh "AUC" `w_chinh_auc' `auc'
if `k' >= 5 & `auc' > 0 & `auc' < 1 {
    local nua = invnormal(0.975) * r(se) / (`auc' * (1 - `auc'))
    sosanh "Hanley-McNeil, cận dưới" `w_chinh_ci95_hm_0' invlogit(logit(`auc')-`nua')
    sosanh "Hanley-McNeil, cận trên" `w_chinh_ci95_hm_1' invlogit(logit(`auc')+`nua')
}

* 4. So sánh ba nhóm: Fisher khi có tần số kỳ vọng dưới 5, ngược lại chi bình phương
quietly levelsof nhom3, local(cac)
if `: word count `cac'' > 1 {
    local nho = .
    foreach i of local cac {
        quietly count if nhom3 == `i'
        local nho = min(`nho', r(N) * `k' / `n', r(N) * (`n' - `k') / `n')
    }
    if `nho' < 5 {
        quietly tabulate nhom3 khong_dat, exact(10)
        sosanh "p so sánh nhóm (Fisher)" `w_phu_so_sanh_nhom_p' r(p_exact)
    }
    else {
        quietly tabulate nhom3 khong_dat, chi2
        sosanh "p so sánh nhóm (chi2)" `w_phu_so_sanh_nhom_p' r(p)
    }
    quietly nptrend khong_dat, group(nhom3) carmitage
    local zt = abs(r(z))
    local pt = r(p)
    sosanh "|z| xu hướng" abs(`w_phu_xu_huong_z') `zt'
    sosanh "p xu hướng, xấp xỉ" `w_phu_xu_huong_p_xap_xi' `pt'
    if `k' < 20 {
        forvalues i = 1/3 {
            quietly count if nhom3 == `i'
            local m`i' = r(N)
            quietly count if nhom3 == `i' & khong_dat == 1
            local x`i' = r(N)
        }
        local goc = `k' * (`m1' + 2 * `m2' + 3 * `m3')
        local t0 = abs(`n' * (`x1' + 2 * `x2' + 3 * `x3') - `goc')
        local pe = 0
        forvalues i = 0/`=min(`k', `m1')' {
            forvalues j = 0/`=min(`k' - `i', `m2')' {
                local l = `k' - `i' - `j'
                if `l' <= `m3' & abs(`n' * (`i' + 2 * `j' + 3 * `l') - `goc') >= `t0' {
                    local pe = `pe' + comb(`m1', `i') * comb(`m2', `j') * comb(`m3', `l') / comb(`n', `k')
                }
            }
        }
        sosanh "p xu hướng, chính xác" `w_phu_xu_huong_p_chinh_xac' `pe'
    }
}

* 5. Mann–Whitney; webapp chỉ có p chính xác khi dưới 20 điểm không đạt hoặc từ 200 điểm trở xuống
if `k' < 20 | `n' <= 200 {
    quietly ranksum r_nc, by(khong_dat) exact
    local pc = r(p_exact)
    sosanh "p Mann-Whitney, chính xác" `w_phu_mann_whitney_p_chinh_xac' `pc'
}
else quietly ranksum r_nc, by(khong_dat)
sosanh "p Mann-Whitney, xấp xỉ" `w_phu_mann_whitney_p_xap_xi' r(p)

* 6. Độ nhạy, độ đặc hiệu tại ngưỡng Youden của webapp
if !missing(`w_phu_youden_nguong') {
    quietly count if khong_dat == 1 & r_nc >= `w_phu_youden_nguong' - 1e-7
    sosanh "độ nhạy Youden" `w_phu_youden_do_nhay' r(N)/`k'
    quietly count if khong_dat == 0 & r_nc < `w_phu_youden_nguong' - 1e-7
    sosanh "độ đặc hiệu Youden" `w_phu_youden_do_dac_hieu' r(N)/(`n'-`k')
}

* 7. Tỷ lệ phát hiện ở 20% điểm cao nhất, đồng hạng tính theo phần; khoảng Wilson
local m = ceil(0.2 * `n' - 1e-9)
gsort -r_nc
local moc = r_nc[`m']
quietly count if r_nc > `moc' + 1e-7
local tren = r(N)
quietly count if r_nc > `moc' + 1e-7 & khong_dat == 1
local a = r(N)
quietly count if abs(r_nc - `moc') <= 1e-7
local bang = r(N)
quietly count if abs(r_nc - `moc') <= 1e-7 & khong_dat == 1
local q = (`a' + r(N) * (`m' - `tren') / `bang') / `k'
local z = invnormal(0.975)
local giua = (`q' + `z'^2 / (2 * `k')) / (1 + `z'^2 / `k')
local rong = `z' * sqrt(`q' * (1 - `q') / `k' + `z'^2 / (4 * `k'^2)) / (1 + `z'^2 / `k')
sosanh "phát hiện ở 20% cao nhất" `w_phu_top20_ty_le' `q'
sosanh "  Wilson, cận dưới" `w_phu_top20_ci95_0' `giua'-`rong'
sosanh "  Wilson, cận trên" `w_phu_top20_ci95_1' `giua'+`rong'

display as text _newline "Số chỉ số so sánh: $NC_SO; lệch: $NC_LECH"
