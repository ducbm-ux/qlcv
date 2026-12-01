# Security Specification (Firestore Rules TDD)

## 1. Data Invariants
1. Every document under `/users/{userId}/...` belongs strictly to `userId == request.auth.uid` with a verified email (`request.auth.token.email_verified == true`).
2. Document IDs (`domainId`, `taskId`, `reminderId`, `logId`, `userId`) must pass `^[a-zA-Z0-9_\-]+$` and length `<= 128`.
3. A `WorkTask` cannot be created unless its referenced `domainId` exists in `/users/{userId}/domains/{domainId}`.
4. `ownerId` and `serverCreatedAt` are immutable once created. `serverCreatedAt == request.time` on create; `serverUpdatedAt == request.time` on create/update.
5. `ActivityLog` entries are append-only (`create` and `read` only; updates and silent deletes are denied).
6. All string fields enforce explicit `.size()` upper bounds and array fields enforce `.size() <= MAX` limits.
7. List queries on subcollections explicitly check `resource.data.ownerId == request.auth.uid`.
8. `TaskYearCounter` documents under `/users/{userId}/taskCounters/{counterId}` enforce `lastSequence >= 0` (`<= 10000000`) and bounded `reusableSequences` (`<= 500` items) so deleted task sequence numbers can be reused atomically without multi-device collisions.
9. `WorkTask.code` is immutable once created (`incoming().code == existing().code`).

## 2. Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated read/write to `/users/uid1/tasks/t1`.
2. Authenticated user with `email_verified == false` creating a task.
3. Cross-user access: `uid2` reading or listing `/users/uid1/tasks`.
4. Identity spoofing: `uid1` creating `/users/uid1/tasks/t1` with `ownerId: "uid2"`.
5. Ghost field injection (Shadow Update): updating task with extra field `isAdmin: true`.
6. Path ID poisoning: creating `/users/uid1/tasks/bad..id!!` with invalid characters or length > 128.
7. Orphaned task: creating task with non-existent `domainId: "missing-domain"`.
8. Immutable overwrite: updating `serverCreatedAt` or `ownerId` on an existing task.
9. Timestamp spoofing: creating task with client-forged `serverCreatedAt` != `request.time`.
10. Silent log tampering: updating or deleting an existing `/users/uid1/activityLogs/log1` document.
11. Unbounded array DoS: creating task with `stages` array > 100 items or `extensions` > 50 items.
12. Invalid enum status/priority: creating task with `status: "hacked"` or `priority: "SUPER"`.
