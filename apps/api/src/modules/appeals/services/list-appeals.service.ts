import { Injectable } from "@nestjs/common";
import { AppealsRepository } from "../appeals.repository.js";

@Injectable()
export class ListAppealsService {
  constructor(private readonly appeals: AppealsRepository) {}

  execute() {
    return this.appeals.pending();
  }
}
