import { Injectable, NotFoundException } from "@nestjs/common";
import { ReviewsRepository } from "../reviews.repository.js";

@Injectable()
export class ReviewHistoryService {
  constructor(private readonly reviews: ReviewsRepository) {}

  async execute(id: string, accountId: string) {
    const history = await this.reviews.history(id, accountId);
    if (!history) throw new NotFoundException();
    return history;
  }
}
