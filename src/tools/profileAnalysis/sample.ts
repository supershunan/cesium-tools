import * as Cesium from 'cesium';

export interface ProfileSample {
    distance: number; // 沿线累计水平距离，米
    height: number; // 地形椭球高，米
    longitude: number; // 经度，度
    latitude: number; // 纬度，度
}

export interface ProfileStats {
    distance: number;
    minHeight: number;
    maxHeight: number;
    avgHeight: number;
    gain: number;
    loss: number;
}

export interface ProfileResult {
    samples: ProfileSample[];
    stats: ProfileStats;
}

/** 沿折线按大地线等距采样；距离不包含起伏造成的三维路程。 */
export async function sampleTerrainProfile(
    terrainProvider: Cesium.TerrainProvider,
    positions: readonly Cesium.Cartographic[],
    sampleCount = 200
): Promise<ProfileResult> {
    if (positions.length < 2) throw new Error('剖面分析至少需要两个点');
    if (!Number.isInteger(sampleCount) || sampleCount < 2 || sampleCount > 5000) {
        throw new Error('剖面采样数量须在 2～5000 之间');
    }
    const segments: { line: Cesium.EllipsoidGeodesic; start: number; length: number }[] = [];
    let total = 0;
    for (let i = 1; i < positions.length; i++) {
        const line = new Cesium.EllipsoidGeodesic(positions[i - 1], positions[i]);
        if (line.surfaceDistance <= 0) continue;
        segments.push({ line, start: total, length: line.surfaceDistance });
        total += line.surfaceDistance;
    }
    if (!total) throw new Error('剖面线长度必须大于零');

    const distances = Array.from({ length: sampleCount }, (_, i) => {
        return (total * i) / (sampleCount - 1);
    });
    const coordinates = distances.map((distance) => {
        const segment =
            segments.find((item) => {
                return distance <= item.start + item.length;
            }) ?? segments[segments.length - 1];
        return segment.line.interpolateUsingSurfaceDistance(
            Math.min(segment.length, distance - segment.start)
        );
    });
    // sampleTerrainMostDetailed 原位写入椭球高；数据精度取决于 terrainProvider 的可用 LOD。
    const sampled = await Cesium.sampleTerrainMostDetailed(terrainProvider, coordinates);
    const samples = sampled.map((point, index): ProfileSample => {
        return {
            distance: distances[index],
            height: point.height,
            longitude: Cesium.Math.toDegrees(point.longitude),
            latitude: Cesium.Math.toDegrees(point.latitude),
        };
    });
    if (
        samples.some((sample) => {
            return !Number.isFinite(sample.height);
        })
    ) {
        throw new Error('剖面线上部分位置没有可用的地形高程');
    }
    return { samples, stats: computeProfileStats(samples) };
}

/** 根据已采样的折线高程计算统计值；爬升和下降为相邻采样点高差之和。 */
export function computeProfileStats(samples: readonly ProfileSample[]): ProfileStats {
    if (samples.length < 2) throw new Error('剖面统计至少需要两个采样点');
    let gain = 0;
    let loss = 0;
    for (let i = 1; i < samples.length; i++) {
        const change = samples[i].height - samples[i - 1].height;
        if (change > 0) gain += change;
        else loss -= change;
    }
    const heights = samples.map((sample) => {
        return sample.height;
    });
    return {
        distance: samples[samples.length - 1].distance,
        minHeight: Math.min(...heights),
        maxHeight: Math.max(...heights),
        avgHeight:
            heights.reduce((sum, height) => {
                return sum + height;
            }, 0) / heights.length,
        gain,
        loss,
    };
}
