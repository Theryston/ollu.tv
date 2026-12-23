import { Injectable } from "@nestjs/common";
import { AdminRepository } from "../admin.repository.js";

@Injectable()
export class SignOutService {
  constructor(private readonly repository: AdminRepository) {}

  async execute(tokenHash: string) {
    await this.repository.signOut(tokenHash);
  }
}
