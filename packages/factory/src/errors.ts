import { Data } from "effect";

/** Typed failure vocabulary of the pipeline (design D3). Internal to the package. */

export class ClassifyError extends Data.TaggedError("ClassifyError")<{ cause: unknown }> {}

export class GenError extends Data.TaggedError("GenError")<{ cause: unknown }> {}

export class VerifyError extends Data.TaggedError("VerifyError")<{ cause: unknown }> {}

export class VerifyTimeout extends Data.TaggedError("VerifyTimeout")<{ ms: number }> {}
