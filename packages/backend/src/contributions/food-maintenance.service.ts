import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { FoodDuplicatesService } from '../food/food-duplicates.service';
import { FoodQualityService } from '../food/food-quality.service';
import { ContributionsService } from './contributions.service';

// A little over a day, so a slow night doesn't leave gaps
const SCAN_WINDOW_MS = 26 * 3_600_000;

/**
 * Nightly upkeep of the food database (Phase 8.2): duplicates among the
 * products added or changed in the last day, every food's quality score,
 * and products waiting to be shared with Open Food Facts.
 */
@Injectable()
export class FoodMaintenanceService {
  private readonly logger = new Logger(FoodMaintenanceService.name);
  private running = false;

  constructor(
    private duplicates: FoodDuplicatesService,
    private quality: FoodQualityService,
    private contributions: ContributionsService,
  ) {}

  @Cron('17 3 * * *')
  async nightly() {
    if (this.running) return;
    this.running = true;
    try {
      const dupes = await this.duplicates.scan(
        new Date(Date.now() - SCAN_WINDOW_MS),
      );
      const changed = await this.quality.refreshAll();
      const shared = await this.contributions.retryShares();
      this.logger.log(
        `Food upkeep: ${dupes.checked} checked for duplicates, ${dupes.merged} merged, ${changed} quality scores changed, ${shared} shares retried`,
      );
    } catch (err) {
      this.logger.error(`Food upkeep failed: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
