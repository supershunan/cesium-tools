import { useEffect, useRef } from 'react';
import { init, use } from 'echarts/core';
import { LineChart } from 'echarts/charts';
import { GridComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { ProfileResult } from '@src/core';

// playground 只注册剖面图需要的 ECharts 组件，避免引入完整图表集合。
use([LineChart, GridComponent, TooltipComponent, CanvasRenderer]);

export default function ProfileChart({
    result,
    onClose,
}: {
    result: ProfileResult;
    onClose: () => void;
}) {
    const containerRef = useRef<HTMLDivElement>(null);
    const { samples, stats } = result;

    useEffect(() => {
        if (!containerRef.current) return;
        const chart = init(containerRef.current);
        chart.setOption({
            animation: false,
            grid: { left: 58, right: 18, top: 24, bottom: 46 },
            xAxis: {
                type: 'value',
                name: '距离 m',
                min: 0,
                max: stats.distance,
                axisLabel: { color: '#d6e4ea' },
                nameTextStyle: { color: '#d6e4ea' },
                splitLine: { lineStyle: { color: 'rgba(255,255,255,0.12)' } },
            },
            yAxis: {
                type: 'value',
                name: '高程 m',
                min: Math.floor(stats.minHeight - 1),
                max: Math.ceil(stats.maxHeight + 1),
                axisLabel: { color: '#d6e4ea' },
                nameTextStyle: { color: '#d6e4ea' },
                splitLine: { lineStyle: { color: 'rgba(255,255,255,0.12)' } },
            },
            tooltip: {
                trigger: 'axis',
                axisPointer: { type: 'cross' },
                formatter: (params: { dataIndex: number } | { dataIndex: number }[]) => {
                    // ECharts 数据索引与原始采样序列一致，可显示该点的地理坐标。
                    const item = Array.isArray(params) ? params[0] : params;
                    const sample = samples[item.dataIndex];
                    if (!sample) return '';
                    return [
                        `距离：${sample.distance.toFixed(1)} m`,
                        `高程：${sample.height.toFixed(1)} m`,
                        `经度：${sample.longitude.toFixed(6)}°`,
                        `纬度：${sample.latitude.toFixed(6)}°`,
                    ].join('<br/>');
                },
            },
            series: [
                {
                    type: 'line',
                    // 平滑只影响曲线显示；悬浮值仍取真实采样点，不插值高程。
                    smooth: true,
                    showSymbol: false,
                    lineStyle: { color: '#ffda57', width: 2 },
                    areaStyle: { color: 'rgba(255,218,87,0.18)' },
                    data: samples.map((sample) => {
                        return [sample.distance, sample.height];
                    }),
                },
            ],
        });
        const observer = new ResizeObserver(() => {
            return chart.resize();
        });
        observer.observe(containerRef.current);
        return () => {
            // 组件卸载或剖面结果变化时释放图表及尺寸监听。
            observer.disconnect();
            chart.dispose();
        };
    }, [samples, stats]);

    return (
        <section className="profile-chart" aria-label="地形剖面分析结果">
            <div className="profile-chart-header">
                <strong>地形剖面</strong>
                <button type="button" onClick={onClose}>
                    关闭
                </button>
            </div>
            <div
                ref={containerRef}
                className="profile-chart-canvas"
                role="img"
                aria-label="沿线距离与地形高程曲线"
            />
            <div className="profile-stats">
                <span>最低 {stats.minHeight.toFixed(1)} m</span>
                <span>最高 {stats.maxHeight.toFixed(1)} m</span>
                <span>平均 {stats.avgHeight.toFixed(1)} m</span>
                <span>爬升 {stats.gain.toFixed(1)} m</span>
                <span>下降 {stats.loss.toFixed(1)} m</span>
            </div>
        </section>
    );
}
