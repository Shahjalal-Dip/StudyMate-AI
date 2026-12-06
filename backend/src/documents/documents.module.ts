import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { TypeOrmModule } from '@nestjs/typeorm';
import { memoryStorage } from 'multer';
import { Document, DocumentChunk } from '../entities';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { PdfService } from './pdf.service';
import { RetrievalService } from './retrieval.service';
import { SummaryService } from './summary.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Document, DocumentChunk]),
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        storage: memoryStorage(), // the PDF itself is not kept; only its extracted text is stored
        limits: { fileSize: Number(cfg.get('MAX_UPLOAD_MB') ?? 15) * 1024 * 1024, files: 1 },
      }),
    }),
  ],
  controllers: [DocumentsController],
  providers: [DocumentsService, PdfService, RetrievalService, SummaryService],
  exports: [DocumentsService, RetrievalService],
})
export class DocumentsModule {}
