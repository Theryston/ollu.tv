import { Injectable } from "@nestjs/common";
import { AdminRepository } from "../admin.repository.js";
import { sessionHash } from "../admin.guard.js";

@Injectable()
export class SignOutService {
  constructor(private readonly repository: AdminRepository) {}

  async execute(token: string) {
    await this.repository.signOut(sessionHash(token));
  }
}
