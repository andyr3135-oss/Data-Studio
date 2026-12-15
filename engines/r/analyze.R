suppressPackageStartupMessages(library(jsonlite))
options(warn=1)
d <- fromJSON(paste(readLines(file("stdin"), warn=FALSE, encoding="UTF-8"), collapse=""))
x <- as.numeric(d$x)
y <- as.numeric(d$y)
n <- length(x)
m <- d$method
ci <- function(z) list(low=z[1],high=z[2])
normal <- function(a) {
  if(length(a)>=3 && length(a)<=5000 && sd(a)>0) shapiro.test(a)$p.value else NA_real_
}
v <- switch(m,
  summary={
    q <- quantile(x,c(.25,.75,.95),names=FALSE)
    h <- if(n>1) qt(.975,n-1)*sd(x)/sqrt(n) else NA_real_
    list(mean=mean(x),median=median(x),sd=sd(x),min=min(x),max=max(x),range=diff(range(x)),
         variance=var(x),q1=q[1],q3=q[2],p95=q[3],low=mean(x)-h,high=mean(x)+h)
  },
  correlation={
    a <- cor.test(x,y,method="pearson")
    c(list(r=unname(a$estimate),p=a$p.value,t=unname(a$statistic),df=n-2),ci(a$conf.int))
  },
  regression={
    a <- lm(y~x)
    b <- summary(a)
    c(list(slope=unname(coef(a)[2]),intercept=unname(coef(a)[1]),r2=b$r.squared,
           t=b$coefficients[2,3],df=n-2,p=b$coefficients[2,4],normal=normal(residuals(a))),
      ci(confint(a)[2,]))
  },
  onesample=,paired=,welch={
    a <- if(m=="onesample") t.test(x,mu=d$mu) else t.test(x,y,paired=m=="paired")
    delta <- if(m=="onesample") mean(x)-d$mu else mean(x)-mean(y)
    c(list(delta=delta,t=unname(a$statistic),df=unname(a$parameter),p=a$p.value,
           normal=normal(if(m=="paired") x-y else x)),ci(a$conf.int))
  },
  anova={
    g <- factor(d$groups)
    fit <- aov(x~g)
    b <- summary(fit)[[1]]
    list(f=b[1,"F value"],df=b[1,"Df"],df2=b[2,"Df"],p=b[1,"Pr(>F)"],
         eta=b[1,"Sum Sq"]/sum(b[,"Sum Sq"]),normal=normal(residuals(fit)))
  },
  capacity={
    peak <- max(x)
    q <- unname(quantile(x,.95))
    list(mean=mean(x),min=min(x),p90=unname(quantile(x,.90)),p99=unname(quantile(x,.99)),
         peak=peak,p95=q,avgUse=100*mean(x)/d$limit,peakUse=100*peak/d$limit,
         above=sum(x>d$limit),aboveTarget=sum(x>d$limit*d$target/100),need=q/(d$target/100),headroom=d$limit-peak)
  },
  stop("method")
)
cat(toJSON(list(engine="R",version=as.character(getRversion()),library=as.character(packageVersion("jsonlite")),metrics=v),
           auto_unbox=TRUE,na="null",digits=NA))
