import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Param,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { AIService } from './ai.service';
import { SuggestionsService } from './suggestions.service';
import { AddMemoryDto, SendMessageDto } from './ai.dto';
import { UtcOffset } from '../common/utc-offset.decorator';

@Controller('ai')
@UseGuards(AuthGuard)
export class AIController {
  constructor(
    private ai: AIService,
    private suggestions: SuggestionsService,
  ) {}

  @Post('message')
  async streamMessage(
    @CurrentUser() user: { supabaseId: string },
    @Body() body: SendMessageDto,
    @UtcOffset() offset: number,
    @Res() res: Response,
  ) {
    // Refused before the stream starts, so the app gets a 403 it understands
    await this.ai.ensureConsent(user.supabaseId);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    try {
      for await (const chunk of this.ai.streamMessage(
        user.supabaseId,
        body.message,
        offset,
        body.suggestions,
      )) {
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      res.write(
        `data: ${JSON.stringify({ type: 'error', error: message })}\n\n`,
      );
    }

    res.end();
  }

  @Get('messages')
  getMessages(@CurrentUser() user: { supabaseId: string }) {
    return this.ai.getMessages(user.supabaseId);
  }

  @Get('nudge')
  async getNudge(
    @CurrentUser() user: { supabaseId: string },
    @UtcOffset() offset: number,
  ) {
    const nudge = await this.ai.getNudge(user.supabaseId, offset);
    return { nudge };
  }

  // ── Changes the coach suggested ───────────────────────────────────────────

  @Post('suggestions/:id/accept')
  accept(@CurrentUser() user: { supabaseId: string }, @Param('id') id: string) {
    return this.suggestions.accept(user.supabaseId, id);
  }

  @Post('suggestions/:id/dismiss')
  dismiss(
    @CurrentUser() user: { supabaseId: string },
    @Param('id') id: string,
  ) {
    return this.suggestions.dismiss(user.supabaseId, id);
  }

  // ── What the coach remembers ──────────────────────────────────────────────

  @Get('memories')
  memories(@CurrentUser() user: { supabaseId: string }) {
    return this.ai.listMemories(user.supabaseId);
  }

  @Post('memories')
  addMemory(
    @CurrentUser() user: { supabaseId: string },
    @Body() body: AddMemoryDto,
  ) {
    return this.ai.addMemory(user.supabaseId, body.text);
  }

  @Delete('memories/:id')
  deleteMemory(
    @CurrentUser() user: { supabaseId: string },
    @Param('id') id: string,
  ) {
    return this.ai.deleteMemory(user.supabaseId, id);
  }

  @Delete('memories')
  clearMemories(@CurrentUser() user: { supabaseId: string }) {
    return this.ai.clearMemories(user.supabaseId);
  }
}
