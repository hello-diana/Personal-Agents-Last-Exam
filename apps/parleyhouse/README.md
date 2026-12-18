# ParleyHouse

Each meeting identifies a section, room and conversation table. Group changes check every learner, seat and balance before releasing any hold. Single offers may lapse without moving the group. Confirmation retires alerts and issues a receipt per enrollment. A scan needs an active seat at the nominated meeting.

This is a workflow contribution for the Environment author to review. It uses PALE Core for version checks, idempotency, event delivery and reset. A task supplies the private account and schedule. No external services, real payments or production data are used. Notifications and their timing belong to the task integration. The package includes a synthetic example and no GUI.

Run the business checks from the public repository root.

```sh
node --test apps/parleyhouse/tests/business.test.cjs
```

The service launcher, metadata structure and licence follow the PALE Notes reference package.
