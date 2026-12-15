import json
import sys
import platform
import numpy as np
import scipy
from scipy import stats as st


def normal(a):
    return st.shapiro(a).pvalue if 3 <= len(a) <= 5000 and np.ptp(a) else None


def calculate(d):
    x, y = np.asarray(d["x"], dtype=float), np.asarray(d["y"], dtype=float)
    n, method = len(x), d["method"]
    if method == "summary":
        mean = x.mean()
        sd = x.std(ddof=1) if n > 1 else np.nan
        h = st.t.ppf(0.975, n - 1) * sd / np.sqrt(n) if n > 1 else np.nan
        q1, med, q3, p95 = np.quantile(x, [0.25, 0.5, 0.75, 0.95])
        v = dict(
            mean=mean,
            median=med,
            sd=sd,
            min=x.min(),
            max=x.max(),
            range=np.ptp(x),
            variance=sd**2,
            q1=q1,
            q3=q3,
            p95=p95,
            low=mean - h,
            high=mean + h,
        )
    elif method == "correlation":
        a = st.pearsonr(x, y)
        r = float(a.statistic)
        lo, hi = a.confidence_interval()
        t = r * np.sqrt((n - 2) / (1 - r * r)) if abs(r) < 1 else None
        v = dict(r=r, p=a.pvalue, t=t, df=n - 2, low=lo, high=hi)
    elif method == "regression":
        a = st.linregress(x, y)
        h = st.t.ppf(0.975, n - 2) * a.stderr
        v = dict(
            slope=a.slope,
            intercept=a.intercept,
            r2=a.rvalue**2,
            t=a.slope / a.stderr if a.stderr else None,
            df=n - 2,
            p=a.pvalue,
            low=a.slope - h,
            high=a.slope + h,
            normal=normal(y - a.intercept - a.slope * x),
        )
    elif method in ("onesample", "paired", "welch"):
        if method == "onesample":
            a = st.ttest_1samp(x, d["mu"])
            delta = x.mean() - d["mu"]
        else:
            a = (
                st.ttest_rel(x, y)
                if method == "paired"
                else st.ttest_ind(x, y, equal_var=False)
            )
            delta = x.mean() - y.mean()
        lo, hi = a.confidence_interval()
        v = dict(
            delta=delta,
            t=a.statistic,
            df=a.df,
            p=a.pvalue,
            low=lo,
            high=hi,
            normal=normal(x - y if method == "paired" else x),
        )
    elif method == "anova":
        groups = np.asarray(d["groups"])
        samples = [x[groups == g] for g in np.unique(groups)]
        a = st.f_oneway(*samples)
        v = dict(
            f=a.statistic,
            df=len(samples) - 1,
            df2=n - len(samples),
            p=a.pvalue,
            eta=sum(len(s) * (s.mean() - x.mean()) ** 2 for s in samples)
            / sum((x - x.mean()) ** 2),
            normal=normal(np.concatenate([s - s.mean() for s in samples])),
        )
    elif method == "capacity":
        peak, q = x.max(), np.quantile(x, 0.95)
        v = dict(
            mean=x.mean(),
            min=x.min(),
            p90=np.quantile(x, 0.90),
            p99=np.quantile(x, 0.99),
            peak=peak,
            p95=q,
            avgUse=100 * x.mean() / d["limit"],
            peakUse=100 * peak / d["limit"],
            above=sum(x > d["limit"]),
            aboveTarget=sum(x > d["limit"] * d["target"] / 100),
            need=q / (d["target"] / 100),
            headroom=d["limit"] - peak,
        )
    else:
        raise ValueError()
    return {
        k: float(val) if val is not None and np.isfinite(val) else None
        for k, val in v.items()
    }


if __name__ == "__main__":
    print(
        json.dumps(
            dict(
                engine="Python",
                version=platform.python_version(),
                library=f"SciPy {scipy.__version__} / NumPy {np.__version__}",
                metrics=calculate(json.load(sys.stdin)),
            ),
            allow_nan=False,
        )
    )
