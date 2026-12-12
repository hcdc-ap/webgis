# Đọc JSON {points, bootstrap_n} từ stdin, chạy run_full_validation THẬT, in tóm tắt JSON.
import sys, json, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
from stats_core import run_full_validation
inp = json.load(sys.stdin)
r = run_full_validation(inp['points'], bootstrap_n=inp.get('bootstrap_n', 200))
u = r['logistic_univariate']; res = (u or {}).get('result') or {}
gc = r['group_comparison']; roc = r['roc_auc']
print(json.dumps({
  'n': r['metadata']['n_points'], 'n_khong_dat': r['metadata']['n_khong_dat'],
  'or': res.get('OR'), 'or_ci': res.get('OR_ci95'), 'p': res.get('p_value'),
  'auc': (roc.get('auc') or {}).get('value'), 'auc_ci': (roc.get('auc') or {}).get('ci95'),
  'trend_p': ((gc.get('trend_test') or {}).get('p_value')),
  'chi2_p': ((gc.get('test') or {}).get('p_value')),
  'sens_keys': sorted((r.get('sensitivity') or {}).keys()),
  'rates': gc.get('rates') or gc.get('by_group'),
}, default=str))
