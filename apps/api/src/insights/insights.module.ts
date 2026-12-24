import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { InsightsClient } from './insights.client.js';
import { InsightsController } from './insights.controller.js';
import { TrendsService } from './trends.service.js';

/** The connection to the FastAPI service, and /api/insights. */
@Module({
  imports: [HttpModule], // provides HttpService
  controllers: [InsightsController],
  providers: [InsightsClient, TrendsService],
  exports: [InsightsClient], // for UploadsService
})
export class InsightsModule {}
