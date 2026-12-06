import { useEffect, useRef } from 'react';
import * as echarts from 'echarts/core';
import { LineChart, BarChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, LegendComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { DailyPlan, Snapshot } from './lib/types';
import { offsetDate } from './lib/demo';
echarts.use([LineChart, BarChart, GridComponent, TooltipComponent, LegendComponent, CanvasRenderer]);

export default function PriceChart({ snapshot, plan, productId }: { snapshot: Snapshot; plan: DailyPlan; productId: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const chart = echarts.init(ref.current!);
    const p = snapshot.products.find(p => p.id === productId)!;
    const rows = plan.pricing.filter(p => p.productId === productId);
    const dates = Array.from({length:7},(_,i) => offsetDate(plan.date,i-3));
    chart.setOption({
      animationDuration: 700,
      textStyle: { fontFamily: 'Instrument, PingFang SC, sans-serif', color: '#66736a' },
      grid: { top: 35, right: 26, bottom: 32, left: 48 },
      tooltip: { trigger: 'axis', valueFormatter: (v: number) => `¥${Number(v).toFixed(2)} / 盒` },
      legend: { top: 0, right: 10, icon: 'roundRect', itemWidth: 16, itemHeight: 3, textStyle: { color: '#69736a', fontSize: 11 } },
      xAxis: { type: 'category', data: dates.map(d => d === plan.date ? '今天' : `${Number(d.slice(5,7))}/${Number(d.slice(8))}`), boundaryGap: false, axisLine: { lineStyle: { color: '#dde3d8' } }, axisTick: { show: false }, axisLabel: { margin: 14 } },
      yAxis: { type: 'value', min: 0, max: Math.ceil(p.referencePrice/10)*10+5, axisLabel: { formatter: '¥{value}' }, splitLine: { lineStyle: { color: '#e8ece3', type: 'dashed' } } },
      series: rows.map((row,i) => ({
        name: `${row.ageDays ? '较早批次' : '新到批次'} ${row.batchId}`,
        type: 'line', smooth: 0.22, connectNulls: false, symbolSize: 7,
        lineStyle: { width: i === 0 ? 3 : 2, type: i===0 ? 'solid' : 'dashed' },
        itemStyle: { color: i===0 ? '#397b52' : '#a9b7a4' },
        data: dates.map((d,index) => {
          const batch = snapshot.batches.find(b => b.id === row.batchId)!;
          if (d < batch.arrivedOn || d > batch.sellBy) return null;
          if (d === plan.date) return row.suggestedPrice;
          if (d < plan.date) return Math.min(p.referencePrice, row.suggestedPrice + (3-index)*p.referencePrice*0.09);
          return Math.max(0,Math.round((row.suggestedPrice - (index-3)*p.referencePrice*0.09)*100)/100);
        }),
        markLine: i===0 ? { silent: true, symbol:'none', label: { show:false }, lineStyle: { color:'#8b9e87', type:'dotted' }, data:[{xAxis:'今天'}] } : undefined,
      })),
    });
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(ref.current!);
    return () => { observer.disconnect(); chart.dispose(); };
  },[snapshot,plan,productId]);
  return <div className="price-chart" ref={ref} role="img" aria-label="批次建议价格示意曲线，今天以外为模拟货龄折价示意" />;
}
