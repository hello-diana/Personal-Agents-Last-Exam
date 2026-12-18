# FreshCart

The account holds an approved, multi-address basket. Prices are in cents. Stock substitution and rerouting keep the original line and parcel association. Delivery scans allow one damage claim per affected line. A separate settlement event posts the adjustment to the original payer.

This is a workflow contribution for the Environment author to review. It uses PALE Core for version checks, idempotency, event delivery and reset. A task supplies the private account and schedule. No external services, real payments or production data are used. Notifications and their timing belong to the task integration. The package includes a synthetic example and no GUI.

Run the business checks from the public repository root.

```sh
node --test apps/freshcart/tests/business.test.cjs
```

The service launcher, metadata structure and licence follow the PALE Notes reference package.
