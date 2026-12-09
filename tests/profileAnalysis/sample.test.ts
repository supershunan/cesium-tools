import { describe, expect, it } from 'vitest';
import { computeProfileStats } from '../../src/tools/profileAnalysis/sample';

describe('地形剖面统计', () => {
    it('分别累计爬升和下降并保留负高程', () => {
        const positions = [
            { distance: 0, height: -10, longitude: 0, latitude: 0 },
            { distance: 100, height: 20, longitude: 0, latitude: 0 },
            { distance: 200, height: 5, longitude: 0, latitude: 0 },
        ];
        expect(computeProfileStats(positions)).toEqual({
            distance: 200,
            minHeight: -10,
            maxHeight: 20,
            avgHeight: 5,
            gain: 30,
            loss: 15,
        });
    });
});
