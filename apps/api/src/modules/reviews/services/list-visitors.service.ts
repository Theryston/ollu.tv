import { Injectable } from "@nestjs/common";
import type { AdminVisitorQuery } from "@ollu/contracts";
import { ReviewsRepository } from "../reviews.repository.js";

@Injectable()
export class ListVisitorsService {
  constructor(private readonly reviews: ReviewsRepository) {}

  execute(query: AdminVisitorQuery) {
    return this.reviews.list(query);
  }
}
