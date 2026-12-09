import { describe, expect, it } from 'vitest';
import { computeContourSegments } from '../../src/tools/contourAnalysis/compute';
import { clipContourSegment } from '../../src/tools/contourAnalysis/index';
import * as turf from '@turf/turf';

describe('等高线网格插值', () => {
    it('在东西向线性坡面生成连续的 5 米等高线', () => {
        const grid = [
            [
                { longitude: 0, latitude: 0, height: 0 },
                { longitude: 1, latitude: 0, height: 10 },
            ],
            [
                { longitude: 0, latitude: 1, height: 0 },
                { longitude: 1, latitude: 1, height: 10 },
            ],
        ];
        const segments = computeContourSegments(grid, 5).filter((segment) => {
            return segment.height === 5;
        });
        expect(segments).toHaveLength(2);
        for (const segment of segments) {
            expect(segment.start[0]).toBeCloseTo(0.5);
            expect(segment.end[0]).toBeCloseTo(0.5);
        }
    });

    it('拒绝无效等高距', () => {
        expect(() => {
            return computeContourSegments([], 0);
        }).toThrow('等高距');
    });

    it('将越过圈选区边缘的等高线裁到边界', () => {
        const boundary = [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
            [0, 0],
        ];
        const clipped = clipContourSegment(
            { height: 5, start: [-1, 0.5], end: [2, 0.5] },
            boundary,
            turf.polygon([boundary])
        );
        expect(clipped).toHaveLength(1);
        expect(clipped[0].start[0]).toBeCloseTo(0);
        expect(clipped[0].end[0]).toBeCloseTo(1);
    });
});
