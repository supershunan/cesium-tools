export type ContourPoint = [longitude: number, latitude: number];

export interface ContourVertex {
    longitude: number; // 度
    latitude: number; // 度
    height: number; // 椭球高，米
}

export interface ContourSegment {
    height: number; // 等高线高程，米
    start: ContourPoint;
    end: ContourPoint;
}

/** 单个三角形与水平高程面的交线。 */
function intersectTriangle(
    triangle: readonly ContourVertex[],
    level: number
): ContourSegment | null {
    const hits: ContourPoint[] = [];
    for (let edge = 0; edge < 3; edge++) {
        const a = triangle[edge];
        const b = triangle[(edge + 1) % 3];
        if (a.height < level === b.height < level) continue;
        const fraction = (level - a.height) / (b.height - a.height);
        hits.push([
            a.longitude + fraction * (b.longitude - a.longitude),
            a.latitude + fraction * (b.latitude - a.latitude),
        ]);
    }
    if (hits.length !== 2 || (hits[0][0] === hits[1][0] && hits[0][1] === hits[1][1])) return null;
    return { height: level, start: hits[0], end: hits[1] };
}

function intersectCell(corners: readonly ContourVertex[], level: number): ContourSegment[] {
    // 同一对角线拆分所有网格，避免鞍点单元的连接方向不确定。
    const first = intersectTriangle([corners[0], corners[1], corners[2]], level);
    const second = intersectTriangle([corners[0], corners[2], corners[3]], level);
    return [first, second].filter((segment): segment is ContourSegment => {
        return segment !== null;
    });
}

/** 在规则网格的两个三角形内线性插值等高线；rows 从南到北、每行从西到东。 */
export function computeContourSegments(
    rows: readonly (readonly ContourVertex[])[],
    interval: number
): ContourSegment[] {
    if (!Number.isFinite(interval) || interval <= 0) throw new Error('等高距必须大于 0 米');
    if (rows.length < 2 || rows[0].length < 2) return [];
    const width = rows[0].length;
    if (
        rows.some((row) => {
            return row.length !== width;
        })
    )
        throw new Error('等高线网格行长度不一致');
    const finite = rows.flat().filter((vertex) => {
        return Number.isFinite(vertex.height);
    });
    if (finite.length === 0) return [];
    const min = Math.min(
        ...finite.map((vertex) => {
            return vertex.height;
        })
    );
    const max = Math.max(
        ...finite.map((vertex) => {
            return vertex.height;
        })
    );
    if ((max - min) / interval > 1000) throw new Error('等高线级数超过 1000，请增大等高距');
    const segments: ContourSegment[] = [];
    for (let level = Math.ceil(min / interval) * interval; level <= max; level += interval) {
        for (let y = 0; y < rows.length - 1; y++) {
            for (let x = 0; x < width - 1; x++) {
                const corners = [rows[y][x], rows[y][x + 1], rows[y + 1][x + 1], rows[y + 1][x]];
                if (
                    corners.some((vertex) => {
                        return !Number.isFinite(vertex.height);
                    })
                )
                    continue;
                segments.push(...intersectCell(corners, level));
            }
        }
    }
    return segments;
}
