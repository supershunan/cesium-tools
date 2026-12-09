import * as Cesium from 'cesium';

/** 雷达站点位置为经纬度；安装高度是高于站点地面的米数。 */
export interface RadarSite {
    id: string;
    longitude: number;
    latitude: number;
    heightMeters: number;
    rangeMeters: number;
    headingDegrees?: number;
    horizontalFovDegrees?: number;
    minElevationDegrees?: number;
    maxElevationDegrees?: number;
}

export interface RadarCoverageOptions {
    /** 统一分析网格边长，单位米；越小越精细，也越慢。 */
    cellSizeMeters?: number;
    /** 每条视线上的地形检查间隔，单位米。 */
    lineSampleStepMeters?: number;
    /** 接收目标高于地面的高度，单位米。 */
    targetHeightMeters?: number;
    /** 最多分析的网格数，避免大范围意外阻塞页面。 */
    maxCells?: number;
    signal?: AbortSignal;
}

export interface RadarCoverageCell {
    longitude: number;
    latitude: number;
    /** 网格中心的地形高程，单位米。 */
    terrainHeightMeters: number;
    /** 该格点可被哪些雷达覆盖；空数组即盲区。 */
    coveredBy: string[];
}

export interface RadarCoverageResult {
    cells: RadarCoverageCell[];
    cellSizeMeters: number;
    /** 基于网格近似计算，单位平方米。 */
    coveredAreaSquareMeters: number;
    blindAreaSquareMeters: number;
    overlapAreaSquareMeters: number;
    /** 每台雷达的覆盖面积，单位平方米。 */
    areaByRadarSquareMeters: Record<string, number>;
}

const EARTH_RADIUS = 6378137;
const radians = (degrees: number) => {
    return (degrees * Math.PI) / 180;
};
const degrees = (value: number) => {
    return (value * 180) / Math.PI;
};

/** 批量采样；无地形 availability 时回退到固定 LOD。 */
async function sampleHeights(provider: Cesium.TerrainProvider, positions: Cesium.Cartographic[]) {
    const result: Cesium.Cartographic[] = [];
    for (let index = 0; index < positions.length; index += 512) {
        const batch = positions.slice(index, index + 512);
        const sampled = provider.availability
            ? await Cesium.sampleTerrainMostDetailed(provider, batch)
            : await Cesium.sampleTerrain(provider, 11, batch);
        if (
            sampled.some((position) => {
                return !Number.isFinite(position.height);
            })
        ) {
            throw new Error('部分地形高程不可用，无法可靠计算覆盖范围');
        }
        result.push(...sampled);
    }
    return result;
}

/**
 * 以所有雷达的最大探测圆外接范围建立统一网格，对地形进行视线遮挡检查。
 * 分析区域为外接矩形内、至少落入一台雷达探测半径的格点；建筑物不参与遮挡。
 */
export async function analyzeRadarCoverage(
    terrainProvider: Cesium.TerrainProvider,
    sites: RadarSite[],
    options: RadarCoverageOptions = {}
): Promise<RadarCoverageResult> {
    if (sites.length === 0) throw new Error('至少需要一个雷达站点');
    const ids = new Set<string>();
    for (const site of sites) {
        if (!site.id || ids.has(site.id)) throw new Error('雷达 ID 必须唯一且非空');
        ids.add(site.id);
        if (
            !Number.isFinite(site.longitude) ||
            !Number.isFinite(site.latitude) ||
            Math.abs(site.latitude) >= 89.9 ||
            !Number.isFinite(site.heightMeters) ||
            site.heightMeters < 0 ||
            !Number.isFinite(site.rangeMeters) ||
            site.rangeMeters <= 0 ||
            (site.horizontalFovDegrees !== undefined &&
                (site.horizontalFovDegrees <= 0 || site.horizontalFovDegrees > 360)) ||
            (site.minElevationDegrees !== undefined &&
                site.maxElevationDegrees !== undefined &&
                site.minElevationDegrees > site.maxElevationDegrees)
        ) {
            throw new Error(`雷达 ${site.id} 参数无效`);
        }
    }
    const cellSize = options.cellSizeMeters ?? 250;
    const lineStep = options.lineSampleStepMeters ?? 250;
    if (cellSize <= 0 || lineStep <= 0) throw new Error('采样间隔必须大于 0');
    const originLon = sites[0].longitude;
    const originLat = sites[0].latitude;
    const cosLat = Math.cos(radians(originLat));
    const toXY = (longitude: number, latitude: number) => {
        return {
            x: radians(longitude - originLon) * EARTH_RADIUS * cosLat,
            y: radians(latitude - originLat) * EARTH_RADIUS,
        };
    };
    const toLonLat = (x: number, y: number) => {
        return {
            longitude: originLon + degrees(x / (EARTH_RADIUS * cosLat)),
            latitude: originLat + degrees(y / EARTH_RADIUS),
        };
    };
    const located = sites.map((site) => {
        return { ...site, ...toXY(site.longitude, site.latitude) };
    });
    const minX = Math.min(
        ...located.map((site) => {
            return site.x - site.rangeMeters;
        })
    );
    const maxX = Math.max(
        ...located.map((site) => {
            return site.x + site.rangeMeters;
        })
    );
    const minY = Math.min(
        ...located.map((site) => {
            return site.y - site.rangeMeters;
        })
    );
    const maxY = Math.max(
        ...located.map((site) => {
            return site.y + site.rangeMeters;
        })
    );
    const columns = Math.ceil((maxX - minX) / cellSize);
    const rows = Math.ceil((maxY - minY) / cellSize);
    if (columns * rows > (options.maxCells ?? 2500))
        throw new Error('分析网格过多，请增大网格边长或减小探测距离');
    const candidates: Array<{ x: number; y: number; longitude: number; latitude: number }> = [];
    for (let row = 0; row < rows; row++)
        for (let column = 0; column < columns; column++) {
            const x = minX + (column + 0.5) * cellSize;
            const y = minY + (row + 0.5) * cellSize;
            if (
                located.some((site) => {
                    return Math.hypot(x - site.x, y - site.y) <= site.rangeMeters;
                })
            ) {
                candidates.push({ x, y, ...toLonLat(x, y) });
            }
        }
    const points = [
        ...located.map((site) => {
            return Cesium.Cartographic.fromDegrees(site.longitude, site.latitude);
        }),
        ...candidates.map((cell) => {
            return Cesium.Cartographic.fromDegrees(cell.longitude, cell.latitude);
        }),
    ];
    const sampled = await sampleHeights(terrainProvider, points);
    const siteHeights = sampled.slice(0, sites.length).map((point) => {
        return point.height ?? 0;
    });
    const cells: RadarCoverageCell[] = candidates.map((cell, index) => {
        return {
            longitude: cell.longitude,
            latitude: cell.latitude,
            terrainHeightMeters: sampled[sites.length + index].height ?? 0,
            coveredBy: [],
        };
    });
    for (let siteIndex = 0; siteIndex < located.length; siteIndex++) {
        const site = located[siteIndex];
        const sourceHeight = siteHeights[siteIndex] + site.heightMeters;
        const rayPoints: Cesium.Cartographic[] = [];
        const rays: Array<{
            cellIndex: number;
            offset: number;
            count: number;
            targetHeight: number;
            distance: number;
        }> = [];
        for (let cellIndex = 0; cellIndex < candidates.length; cellIndex++) {
            if (options.signal?.aborted) throw new DOMException('分析已取消', 'AbortError');
            const cell = candidates[cellIndex];
            const distance = Math.hypot(cell.x - site.x, cell.y - site.y);
            if (distance > site.rangeMeters) continue;
            const heading = (degrees(Math.atan2(cell.x - site.x, cell.y - site.y)) + 360) % 360;
            const delta = ((heading - (site.headingDegrees ?? 0) + 540) % 360) - 180;
            if (Math.abs(delta) > (site.horizontalFovDegrees ?? 360) / 2) continue;
            const targetHeight =
                cells[cellIndex].terrainHeightMeters + (options.targetHeightMeters ?? 0);
            const elevation = degrees(Math.atan2(targetHeight - sourceHeight, distance));
            if (
                elevation < (site.minElevationDegrees ?? -90) ||
                elevation > (site.maxElevationDegrees ?? 90)
            )
                continue;
            if (distance < cellSize * 0.25) {
                cells[cellIndex].coveredBy.push(site.id);
                continue;
            }
            const count = Math.max(0, Math.ceil(distance / lineStep) - 1);
            const offset = rayPoints.length;
            for (let sampleIndex = 0; sampleIndex < count; sampleIndex++) {
                const fraction = (sampleIndex + 1) / (count + 1);
                const coordinate = toLonLat(
                    site.x + (cell.x - site.x) * fraction,
                    site.y + (cell.y - site.y) * fraction
                );
                rayPoints.push(
                    Cesium.Cartographic.fromDegrees(coordinate.longitude, coordinate.latitude)
                );
            }
            rays.push({ cellIndex, offset, count, targetHeight, distance });
        }
        const terrain = await sampleHeights(terrainProvider, rayPoints);
        for (const ray of rays) {
            let blocked = false;
            for (let index = 0; index < ray.count; index++) {
                const fraction = (index + 1) / (ray.count + 1);
                // 地球曲率使中间的地面相对端点连线抬高。
                const curvature =
                    (ray.distance * ray.distance * fraction * (1 - fraction)) / (2 * EARTH_RADIUS);
                const lineHeight =
                    sourceHeight + (ray.targetHeight - sourceHeight) * fraction - curvature;
                if ((terrain[ray.offset + index].height ?? 0) > lineHeight) {
                    blocked = true;
                    break;
                }
            }
            if (!blocked) cells[ray.cellIndex].coveredBy.push(site.id);
        }
    }
    const cellArea = cellSize * cellSize;
    const areaByRadarSquareMeters = Object.fromEntries(
        sites.map((site) => {
            return [
                site.id,
                cells.filter((cell) => {
                    return cell.coveredBy.includes(site.id);
                }).length * cellArea,
            ];
        })
    );
    return {
        cells,
        cellSizeMeters: cellSize,
        coveredAreaSquareMeters:
            cells.filter((cell) => {
                return cell.coveredBy.length > 0;
            }).length * cellArea,
        blindAreaSquareMeters:
            cells.filter((cell) => {
                return cell.coveredBy.length === 0;
            }).length * cellArea,
        overlapAreaSquareMeters:
            cells.filter((cell) => {
                return cell.coveredBy.length > 1;
            }).length * cellArea,
        areaByRadarSquareMeters,
    };
}
