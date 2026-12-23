import { Injectable, NotFoundException } from "@nestjs/common";
import type { BanDecision } from "@ollu/contracts";
import { ReviewsRepository } from "../reviews.repository.js";

@Injectable()
export class ManageBansService {
  constructor(private readonly reviews: ReviewsRepository) {}

  async execute(id: string, change?: { accountId: string; decision: BanDecision }) {
    const state = await this.reviews.bans(id, change);
    if (!state) throw new NotFoundException();
    return state;
  }
}
