import { useEffect, useRef } from "react";
import * as ec from "echarts/core";
import { LineChart, BarChart, ScatterChart } from "echarts/charts";
import {
  LegendComponent,
  GridComponent,
  TooltipComponent,
  MarkLineComponent,
  DataZoomComponent,
  ToolboxComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { directionName } from "./TrafficReview";
import type { Result, T } from "./lib";
ec.use([
  CanvasRenderer,
  LineChart,
  BarChart,
  ScatterChart,
  LegendComponent,
  GridComponent,
  TooltipComponent,
  MarkLineComponent,
  DataZoomComponent,
  ToolboxComponent,
]);
export function Chart({
  record,
  dark,
  t,
}: {
  record: Result;
  dark: boolean;
  t: T;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current!,
      chart = ec.init(el);
    const { spec: s, points, variables: v, metrics: m } = record.result;
    const comparison = record.result.traffic;
    const scatter = ["correlation", "regression", "paired"].includes(s.method),
      traffic = s.method === "capacity",
      line = traffic || s.method === "onesample";
    const axis = dark ? "#a8b2c5" : "#626e82",
      split = dark ? "#303749" : "#e8ecf2",
      primary = dark ? "#99adff" : "#4d5bea";
    const xs = points.map((p) => Number(p[0])),
      a = Math.min(...xs),
      b = Math.max(...xs);
    const bars = {
      type: scatter ? "scatter" : line ? "line" : "bar",
      data: scatter ? points : points.map((p) => p[1]),
      symbolSize: 7,
      showSymbol: points.length < 30,
      name: traffic
        ? "Mbps"
        : scatter
          ? v[1]
          : s.method === "summary"
            ? t("빈도", "Frequency")
            : v[0],
      barMaxWidth: 72,
      itemStyle: { color: primary, borderRadius: [4, 4, 0, 0] },
      areaStyle: line ? { color: "rgba(93,106,237,.12)" } : undefined,
      markLine: traffic
        ? {
            silent: true,
            symbol: "none",
            label: { position: "insideEndTop", color: axis },
            data: [
              { yAxis: s.limit, lineStyle: { color: "#eb7954" } },
              {
                yAxis: m.p95,
                lineStyle: { color: "#0aa98b" },
                label: { formatter: "P95" },
              },
            ],
          }
        : undefined,
    };
    const fit =
      s.method === "regression"
        ? [
            {
              type: "line",
              symbol: "none",
              data: [a, b].map((x) => [x, m.slope! * x + m.intercept!]),
              lineStyle: { color: "#11a18d" },
            },
          ]
        : [];
    const rates = comparison?.directions.map((part, i) => ({
      type: "line",
      name: directionName(t, part.key),
      data: part.series,
      showSymbol: part.series.length < 30,
      symbolSize: 6,
      itemStyle: {
        color: part.key === "tx" ? (dark ? "#53ceaf" : "#078871") : primary,
      },
      lineStyle: { type: part.key === "tx" ? "dashed" : "solid" },
      markLine:
        i === 0
          ? {
              silent: true,
              symbol: "none",
              label: { position: "insideEndTop", color: axis },
              data: [
                {
                  yAxis: comparison.threshold,
                  lineStyle: { color: "#eb7954" },
                },
              ],
            }
          : undefined,
    }));
    chart.setOption({
      legend: comparison
        ? { top: 28, left: 12, textStyle: { color: axis }, selectedMode: false }
        : undefined,
      animation: false,
      backgroundColor: dark ? "#1c2230" : "#ffffff",
      tooltip: {
        trigger: scatter ? "item" : "axis",
        renderMode: "richText",
        confine: true,
      },
      toolbox: {
        right: 8,
        feature: {
          dataZoom: {
            title: { zoom: t("확대", "Zoom"), back: t("복원", "Reset") },
          },
          saveAsImage: { title: "PNG", pixelRatio: 2, name: "analysis" },
        },
      },
      grid: {
        top: comparison ? 68 : 49,
        bottom: 52,
        left: 22,
        right: 24,
      },
      dataZoom: [
        { type: "inside" },
        {
          type: "slider",
          height: 16,
          bottom: 10,
          borderColor: split,
          textStyle: { color: axis },
        },
      ],
      xAxis: {
        type: scatter ? "value" : "category",
        scale: scatter,
        data: scatter
          ? undefined
          : (comparison?.labels ?? points.map((p) => p[0])),
        axisTick: { show: false },
        splitLine: { show: false },
        axisLine: { lineStyle: { color: split } },
        axisLabel: {
          color: axis,
          hideOverlap: true,
          formatter:
            comparison &&
            ["regular", "irregular"].includes(comparison.timeStatus)
              ? (v: string) => v.slice(5, 16)
              : undefined,
          width: 98,
          overflow: "truncate",
        },
      },
      yAxis: {
        type: "value",
        max: comparison
          ? ({ max }: { max: number }) =>
              Math.max(max, comparison.threshold) * 1.08
          : undefined,
        splitNumber: 5,
        scale: scatter,
        axisLabel: {
          color: axis,
          showMaxLabel: comparison ? false : undefined,
          formatter: comparison
            ? (n: number) => Number(n.toPrecision(4)).toString()
            : undefined,
        },
        splitLine: { lineStyle: { color: split, type: "dashed" } },
      },
      series: rates ?? [bars, ...fit],
    });
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(el);
    return () => {
      observer.disconnect();
      chart.dispose();
    };
  }, [record, dark, t]);
  return (
    <div
      className="chart"
      ref={ref}
      role="img"
      aria-label={t("분석 그래프", "Analysis chart")}
    />
  );
}
