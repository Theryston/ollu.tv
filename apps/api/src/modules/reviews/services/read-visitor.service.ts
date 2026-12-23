import { Injectable, NotFoundException } from "@nestjs/common";
import { ReviewsRepository } from "../reviews.repository.js";

@Injectable()
export class ReadVisitorService {
  constructor(private readonly reviews: ReviewsRepository) {}

  async execute(id: string) {
    const visitor = await this.reviews.detail(id);
    if (!visitor) throw new NotFoundException();
    return visitor;
  }
}
