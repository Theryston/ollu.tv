import { BadRequestException } from "@nestjs/common";
import { countryRoomSchema } from "@ollu/contracts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { ZodValidationPipe } from "../src/shared/http/zod-validation.pipe.js";

const pipe = new ZodValidationPipe(z.strictObject({ countryRoom: countryRoomSchema }));

test("a validated Country Room reaches the action", async () => {
  assert.deepEqual(await pipe.transform({ countryRoom: "US" }), { countryRoom: "US" });
});

test("invalid and extra fields produce a safe HTTP 400 error", async () => {
  for (const input of [{ countryRoom: "private" }, { countryRoom: "BR", isAdmin: true }, null]) {
    await assert.rejects(pipe.transform(input), (error) => {
      assert.ok(error instanceof BadRequestException);
      assert.equal(error.getStatus(), 400);
      assert.equal(error.message, "Invalid request data.");
      return true;
    });
  }
});
