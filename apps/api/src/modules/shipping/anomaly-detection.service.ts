import { Injectable } from '@nestjs/common';
import type {
  AnomalyDetectionConfigDto,
  AnomalyResultDto,
  SeasonalBaselineDto,
} from '@philpzo/contracts';
import { schema } from '@philpzo/database';
import { and, eq, gte, lt, sql, avg, stddevPop } from 'drizzle-orm';
import { DRIZZLE_DB } from '../../infra/database.module';

@Injectable()
export class AnomalyDetectionService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: any) {}

  // ============================================================
  // Z-Score Anomaly Detection
  // ============================================================

  async detectZScoreAnomalies(
    config: AnomalyDetectionConfigDto,
    dateRange: { from: Date; to: Date },
  ): Promise<AnomalyResultDto[]> {
    const { metric, sensitivity = 0.95, minSamples = 30 } = config;

    // Get historical data for the metric
    const historicalData = await this.getMetricHistory(metric, dateRange);

    if (historicalData.length < minSamples) {
      return [];
    }

    // Calculate mean and std dev
    const values = historicalData.map((d) => d.value);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const variance = values.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / values.length;
    const stdDev = Math.sqrt(variance);

    if (stdDev === 0) return [];

    // Z-score threshold for given sensitivity
    // 0.95 -> 1.96, 0.99 -> 2.58, 0.999 -> 3.29
    const zThreshold = this.getZThreshold(sensitivity);

    // Get recent data points to check for anomalies
    const recentData = await this.getRecentMetricData(metric, 24); // last 24 hours

    const anomalies: AnomalyResultDto[] = [];

    for (const point of recentData) {
      const zScore = Math.abs((point.value - mean) / stdDev);
      const isAnomaly = zScore > zThreshold;

      if (isAnomaly) {
        anomalies.push({
          metric,
          timestamp: point.timestamp,
          expectedValue: mean,
          actualValue: point.value,
          deviation: (point.value - mean) / mean,
          severity: this.getSeverityFromZScore(zScore),
          isAnomaly: true,
          context: {
            zScore,
            mean,
            stdDev,
            sampleCount: historicalData.length,
            algorithm: 'Z_SCORE',
          },
        });
      }
    }

    return anomalies;
  }

  // ============================================================
  // IQR (Interquartile Range) Anomaly Detection
  // ============================================================

  async detectIqrAnomalies(
    config: AnomalyDetectionConfigDto,
    dateRange: { from: Date; to: Date },
  ): Promise<AnomalyResultDto[]> {
    const { metric, minSamples = 30 } = config;

    const historicalData = await this.getMetricHistory(metric, dateRange);

    if (historicalData.length < minSamples) {
      return [];
    }

    const values = historicalData.map((d) => d.value).sort((a, b) => a - b);
    const q1 = this.percentile(values, 25);
    const q3 = this.percentile(values, 75);
    const iqr = q3 - q1;

    if (iqr === 0) return [];

    const lowerBound = q1 - 1.5 * iqr;
    const upperBound = q3 + 1.5 * iqr;

    const recentData = await this.getRecentMetricData(metric, 24);
    const anomalies: AnomalyResultDto[] = [];

    for (const point of recentData) {
      const isAnomaly = point.value < lowerBound || point.value > upperBound;

      if (isAnomaly) {
        const deviation = point.value > upperBound
          ? (point.value - upperBound) / upperBound
          : (lowerBound - point.value) / lowerBound;

        anomalies.push({
          metric,
          timestamp: point.timestamp,
          expectedValue: (q1 + q3) / 2,
          actualValue: point.value,
          deviation,
          severity: this.getSeverityFromDeviation(deviation),
          isAnomaly: true,
          context: {
            q1,
            q3,
            iqr,
            lowerBound,
            upperBound,
            algorithm: 'IQR',
          },
        });
      }
    }

    return anomalies;
  }

  // ============================================================
  // Seasonal Baseline
  // ============================================================

  async computeSeasonalBaseline(
    metric: string,
    period: 'DAILY' | 'WEEKLY' | 'MONTHLY',
    lookbackDays: number = 90,
  ): Promise<SeasonalBaselineDto> {
    const to = new Date();
    const from = new Date(to);
    from.setDate(from.getDate() - lookbackDays);

    const data = await this.getMetricHistory(metric, { from, to });

    const baselines: SeasonalBaselineDto['baselines'] = [];

    if (period === 'DAILY') {
      // Group by hour of day
      const hourlyData = new Map<number, number[]>();
      for (const point of data) {
        const hour = new Date(point.timestamp).getHours();
        if (!hourlyData.has(hour)) hourlyData.set(hour, []);
        hourlyData.get(hour)!.push(point.value);
      }

      for (const [hour, values] of hourlyData) {
        if (values.length < 5) continue;
        baselines.push({
          periodKey: `HOUR_${hour.toString().padStart(2, '0')}`,
          mean: values.reduce((a, b) => a + b, 0) / values.length,
          stdDev: this.stdDev(values),
          min: Math.min(...values),
          max: Math.max(...values),
          sampleCount: values.length,
        });
      }
    } else if (period === 'WEEKLY') {
      // Group by day of week
      const dailyData = new Map<number, number[]>();
      for (const point of data) {
        const day = new Date(point.timestamp).getDay(); // 0 = Sunday
        if (!dailyData.has(day)) dailyData.set(day, []);
        dailyData.get(day)!.push(point.value);
      }

      const dayNames = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
      for (const [day, values] of dailyData) {
        if (values.length < 3) continue;
        baselines.push({
          periodKey: dayNames[day],
          mean: values.reduce((a, b) => a + b, 0) / values.length,
          stdDev: this.stdDev(values),
          min: Math.min(...values),
          max: Math.max(...values),
          sampleCount: values.length,
        });
      }
    } else if (period === 'MONTHLY') {
      // Group by week of month
      const weeklyData = new Map<number, number[]>();
      for (const point of data) {
        const date = new Date(point.timestamp);
        const weekOfMonth = Math.ceil(date.getDate() / 7);
        if (!weeklyData.has(weekOfMonth)) weeklyData.set(weekOfMonth, []);
        weeklyData.get(weekOfMonth)!.push(point.value);
      }

      for (const [week, values] of weeklyData) {
        if (values.length < 2) continue;
        baselines.push({
          periodKey: `WEEK_${week}`,
          mean: values.reduce((a, b) => a + b, 0) / values.length,
          stdDev: this.stdDev(values),
          min: Math.min(...values),
          max: Math.max(...values),
          sampleCount: values.length,
        });
      }
    }

    const validUntil = new Date();
    validUntil.setDate(validUntil.getDate() + 7); // Valid for 1 week

    return {
      metric,
      period,
      baselines,
      computedAt: new Date().toISOString(),
      validUntil: validUntil.toISOString(),
    };
  }

  async detectSeasonalAnomalies(
    metric: string,
    period: 'DAILY' | 'WEEKLY' | 'MONTHLY',
    sensitivity: number = 0.95,
  ): Promise<AnomalyResultDto[]> {
    const baseline = await this.computeSeasonalBaseline(metric, period);
    const now = new Date();

    // Get current period key
    let currentKey: string;
    if (period === 'DAILY') {
      currentKey = `HOUR_${now.getHours().toString().padStart(2, '0')}`;
    } else if (period === 'WEEKLY') {
      const dayNames = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
      currentKey = dayNames[now.getDay()];
    } else {
      const weekOfMonth = Math.ceil(now.getDate() / 7);
      currentKey = `WEEK_${weekOfMonth}`;
    }

    const baselineData = baseline.baselines.find((b) => b.periodKey === currentKey);
    if (!baselineData || baselineData.sampleCount < 10) {
      return [];
    }

    // Get recent data points
    const recentData = await this.getRecentMetricData(metric, 1); // last hour
    const anomalies: AnomalyResultDto[] = [];

    const zThreshold = this.getZThreshold(sensitivity);

    for (const point of recentData) {
      const zScore = Math.abs((point.value - baselineData.mean) / (baselineData.stdDev || 1));
      const isAnomaly = zScore > zThreshold;

      if (isAnomaly) {
        anomalies.push({
          metric,
          timestamp: point.timestamp,
          expectedValue: baselineData.mean,
          actualValue: point.value,
          deviation: (point.value - baselineData.mean) / baselineData.mean,
          severity: this.getSeverityFromZScore(zScore),
          isAnomaly: true,
          context: {
            zScore,
            baseline: baselineData,
            period,
            algorithm: 'SEASONAL_HYBRID_ESD',
          },
        });
      }
    }

    return anomalies;
  }

  // ============================================================
  // Run All Detectors
  // ============================================================

  async runAllDetectors(
    metric: string,
    dateRange: { from: Date; to: Date },
    configs: AnomalyDetectionConfigDto[],
  ): Promise<AnomalyResultDto[]> {
    const allAnomalies: AnomalyResultDto[] = [];

    for (const config of configs) {
      if (config.metric !== metric) continue;

      let anomalies: AnomalyResultDto[] = [];

      switch (config.algorithm) {
        case 'Z_SCORE':
          anomalies = await this.detectZScoreAnomalies(config, dateRange);
          break;
        case 'IQR':
          anomalies = await this.detectIqrAnomalies(config, dateRange);
          break;
        case 'SEASONAL_HYBRID_ESD':
          anomalies = await this.detectSeasonalAnomalies(metric, config.seasonality || 'WEEKLY', config.sensitivity);
          break;
        case 'ISOLATION_FOREST':
          // Would need ML library - skip for now
          break;
      }

      allAnomalies.push(...anomalies);
    }

    // Deduplicate by timestamp + metric
    const seen = new Set<string>();
    return allAnomalies.filter((a) => {
      const key = `${a.metric}-${a.timestamp}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  // ============================================================
  // Helper Methods
  // ============================================================

  private async getMetricHistory(metric: string, dateRange: { from: Date; to: Date }): Promise<Array<{ timestamp: string; value: number }>> {
    // This would query from a metrics table
    // For now, return mock data based on metric
    return this.generateMockMetricData(metric, dateRange);
  }

  private async getRecentMetricData(metric: string, hours: number): Promise<Array<{ timestamp: string; value: number }>> {
    const to = new Date();
    const from = new Date(to);
    from.setHours(from.getHours() - hours);

    return this.generateMockMetricData(metric, { from, to });
  }

  private generateMockMetricData(metric: string, dateRange: { from: Date; to: Date }): Array<{ timestamp: string; value: number }> {
    // Generate realistic mock data for different metrics
    const data: Array<{ timestamp: string; value: number }> = [];
    const current = new Date(dateRange.from);

    const baseValues: Record<string, { mean: number; stdDev: number; trend: number }> = {
      'on_time_delivery_rate': { mean: 88, stdDev: 5, trend: 0 },
      'ndr_rate': { mean: 8, stdDev: 3, trend: 0 },
      'rto_rate': { mean: 5, stdDev: 2, trend: 0 },
      'pickup_success_rate': { mean: 94, stdDev: 3, trend: 0 },
      'avg_delivery_days': { mean: 2.5, stdDev: 0.8, trend: 0 },
      'cod_collection_rate': { mean: 92, stdDev: 4, trend: 0 },
      'shipment_volume': { mean: 1000, stdDev: 200, trend: 0.1 },
      'shipping_cost_per_shipment': { mean: 12000, stdDev: 3000, trend: 0 },
      'courier_latency_ms': { mean: 250, stdDev: 100, trend: 0 },
      'courier_error_rate': { mean: 1.5, stdDev: 1, trend: 0 },
    };

    const config = baseValues[metric] || { mean: 50, stdDev: 10, trend: 0 };

    while (current <= dateRange.to) {
      // Add some daily seasonality
      const hour = current.getHours();
      const seasonalFactor = Math.sin((hour / 24) * 2 * Math.PI) * 0.1;

      // Add weekly seasonality
      const dayOfWeek = current.getDay();
      const weeklyFactor = (dayOfWeek === 0 || dayOfWeek === 6) ? -0.15 : 0; // Lower on weekends

      // Add noise
      const noise = (Math.random() - 0.5) * 2 * config.stdDev;

      // Add trend
      const daysSinceStart = (current.getTime() - dateRange.from.getTime()) / 86400000;
      const trendFactor = daysSinceStart * config.trend;

      const value = config.mean * (1 + seasonalFactor + weeklyFactor) + noise + trendFactor;

      data.push({
        timestamp: new Date(current).toISOString(),
        value: Math.max(0, value),
      });

      current.setHours(current.getHours() + 1);
    }

    return data;
  }

  private getZThreshold(sensitivity: number): number {
    // Common z-score thresholds
    if (sensitivity >= 0.999) return 3.29;
    if (sensitivity >= 0.99) return 2.58;
    if (sensitivity >= 0.95) return 1.96;
    if (sensitivity >= 0.90) return 1.645;
    return 1.96;
  }

  private getSeverityFromZScore(zScore: number): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
    if (zScore > 4) return 'CRITICAL';
    if (zScore > 3) return 'HIGH';
    if (zScore > 2) return 'MEDIUM';
    return 'LOW';
  }

  private getSeverityFromDeviation(deviation: number): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
    const absDev = Math.abs(deviation);
    if (absDev > 1.0) return 'CRITICAL'; // 100% deviation
    if (absDev > 0.5) return 'HIGH';     // 50% deviation
    if (absDev > 0.25) return 'MEDIUM';  // 25% deviation
    return 'LOW';
  }

  private percentile(sortedArray: number[], p: number): number {
    if (sortedArray.length === 0) return 0;
    const index = (p / 100) * (sortedArray.length - 1);
    const lower = Math.floor(index);
    const upper = Math.ceil(index);
    const weight = index % 1;
    return sortedArray[lower] * (1 - weight) + sortedArray[upper] * weight;
  }

  private stdDev(values: number[]): number {
    if (values.length === 0) return 0;
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const variance = values.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / values.length;
    return Math.sqrt(variance);
  }
}