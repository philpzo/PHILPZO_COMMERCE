import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { CatalogAuthoringController } from './catalog-authoring.controller';
import { CatalogModerationController } from './catalog-moderation.controller';
import { CatalogPublicController } from './catalog-public.controller';
import { CatalogService } from './catalog.service';
import { MediaStorageAdapter } from './media/media-storage.adapter';
import { CatalogSearchAdapter } from './search/catalog-search.adapter';

@Module({
  imports: [IdentityModule],
  controllers: [CatalogPublicController, CatalogAuthoringController, CatalogModerationController],
  providers: [CatalogService, MediaStorageAdapter, CatalogSearchAdapter],
  exports: [CatalogService, MediaStorageAdapter, CatalogSearchAdapter],
})
export class CatalogModule {}
