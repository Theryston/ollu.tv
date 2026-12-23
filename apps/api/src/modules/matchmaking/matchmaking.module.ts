import { EndReportedMatchService } from "./services/end-reported-match.service.js";
import { SignalsModule } from "../signals/signals.module.js";
import { Module } from "@nestjs/common";
import { ReportsPersistenceModule } from "../reports/reports-persistence.module.js";
import { ConversationsModule } from "../conversations/conversations.module.js";
import { GuestsModule } from "../guests/guests.module.js";
import { MatchmakingRepository } from "./matchmaking.repository.js";
import { AcknowledgeMatchService } from "./services/acknowledge-match.service.js";
import { AuthorizeConversationService } from "./services/authorize-conversation.service.js";
import { CancelSearchService } from "./services/cancel-search.service.js";
import { CheckMatchAccessService } from "./services/check-match-access.service.js";
import { LeaveMatchService } from "./services/leave-match.service.js";
import { ListParticipantsService } from "./services/list-participants.service.js";
import { RequireConfirmedGuestService } from "./services/require-confirmed-guest.service.js";
import { NextMatchService } from "./services/next-match.service.js";
import { PublishMatchesService } from "./services/publish-matches.service.js";
import { ReserveMatchesService } from "./services/reserve-matches.service.js";
import { ResumeMatchService } from "./services/resume-match.service.js";
import { SuspendMatchService } from "./services/suspend-match.service.js";
import { StartSearchService } from "./services/start-search.service.js";
import { TransferControlService } from "./services/transfer-control.service.js";

const actions = [
  EndReportedMatchService,
  AuthorizeConversationService, StartSearchService, CancelSearchService, AcknowledgeMatchService, NextMatchService, LeaveMatchService,
  ListParticipantsService, TransferControlService, PublishMatchesService, ResumeMatchService, SuspendMatchService,
];

@Module({
  imports: [SignalsModule, ReportsPersistenceModule, GuestsModule, ConversationsModule],
  providers: [MatchmakingRepository, CheckMatchAccessService, RequireConfirmedGuestService, ReserveMatchesService, ...actions],
  exports: actions,
})
export class MatchmakingModule {}
