import { Module } from '@nestjs/common';
import { LeadsController } from './leads.controller';
import { LeadsService } from './leads.service';
import { LeadImportService } from './lead-import.service';

@Module({ controllers: [LeadsController], providers: [LeadsService, LeadImportService], exports: [LeadsService] })
export class LeadsModule {}
