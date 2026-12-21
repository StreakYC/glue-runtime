# glue-runtime

This library contains the APIs for Glue scripts to connect to various services and integrations
including GitHub, Gmail, webhooks, cron schedules, Stripe, Intercom, Webflow, and Streak. Events
from these integrations can trigger your Glue scripts to perform automated tasks.

## Quick Start

```typescript
import { glue } from "@glue/runtime";

// Listen for GitHub pull requests
glue.github.onPullRequestEvent("owner", "repo", (event) => {
  console.log(`New PR: ${event.payload.pull_request.title}`);
});

// Schedule recurring tasks
glue.cron.everyXMinutes(30, () => {
  console.log("Running scheduled task");
});

// Handle webhooks
glue.webhook.onPost((event) => {
  const data = JSON.parse(event.bodyText || "{}");
  console.log("Webhook received:", data);
});
```

```bash
glue dev myGlueFile.ts
```

## Event Sources

### GitHub

Monitor GitHub repositories and organizations for various events like pull requests, issues, pushed
commits, and more.

```typescript
// Listen for specific repository events
glue.github.onRepoEvent("owner", "repo", ["push", "release"], (event) => {
  if (event.event === "push") {
    console.log(`Push to ${event.payload.ref}`);
  }
});

// Monitor pull requests
glue.github.onPullRequestEvent("owner", "repo", (event) => {
  if (event.payload.action === "opened") {
    // Handle new PR
  }
});
```

### Gmail

React to new emails in connected Gmail accounts.

```typescript
glue.gmail.onMessage((event) => {
  console.log(`New email: ${event.subject}`);
}, {
  accountEmailAddress: "support@company.com",
});
```

### Webhooks

Create HTTP endpoints that can receive requests from external services.

```typescript
// Handle any HTTP method
glue.webhook.onWebhook((event) => {
  console.log(`${event.method} request to ${event.urlParams}`);
});

// Specific methods
glue.webhook.onGet((event) => {
  // Handle GET requests
});

glue.webhook.onPost((event) => {
  const payload = JSON.parse(event.bodyText || "{}");
  // Process POST data
});
```

### Cron

Schedule your glue to run on a set schedule

```typescript
// Using cron expressions
glue.cron.onCron("0 0 * * *", () => {
  console.log("Running at midnight");
});

// Convenient helpers
glue.cron.everyXMinutes(15, () => {
  console.log("Every 15 minutes");
});

glue.cron.everyXHours(6, () => {
  console.log("Every 6 hours");
});
```

### Stripe

Handle payment and subscription lifecycle events.

```typescript
// Customer events
glue.stripe.onCustomerCreated((event) => {
  const customer = event.data.object;
  console.log(`New customer: ${customer.email}`);
});

// Payment events
glue.stripe.onPaymentSucceeded((event) => {
  const payment = event.data.object;
  // Process successful payment
});

// Subscription events
glue.stripe.onSubscriptionCreated((event) => {
  const subscription = event.data.object;
  // Grant access
});
```

### QuickBooks Online

React to accounting entity changes from a connected QuickBooks company. QuickBooks webhook events
(CloudEvents) don't contain the full entity. Instead they contain an `intuitentityid` which can be
used to fetch the full entity using a credential fetcher.

```typescript
const credentials = glue.quickbooks.createCredentialFetcher({
  accountSelector: { realmId: "1234567890" },
});

glue.quickbooks.onCustomerCreated(async (event) => {
  const { accessToken, realmId } = await credentials.get();
  console.log(event.type, event.intuitentityid, realmId);
  const customer = await fetch(
    `https://quickbooks.api.intuit.com/v3/company/${realmId}/customer/${event.intuitentityid}`,
    {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );
}, {
  accountSelector: { realmId: "1234567890" },
});

glue.quickbooks.onEvents([
  "qbo.invoice.created.v1",
  "qbo.invoice.updated.v1",
], (event) => {
  console.log(event.id, event.type, event.intuitaccountid);
});
```

### Intercom

Monitor customer conversations and support interactions.

```typescript
glue.intercom.onConversationClosed((event) => {
  const conversation = event.data.item; // Intercom.Conversation
  console.log(event.app_id); // Workspace ID
  console.log(event.id); // Webhook delivery ID
  console.log(event.created_at); // Delivery timestamp
  // Track support metrics
});

const intercomTopics = ["contact.created", "conversation.admin.closed"] as const;
glue.intercom.onEvent(intercomTopics, (event) => {
  switch (event.topic) {
    case "contact.created":
      // event.data.item is Intercom.Contact
      break;
    case "conversation.admin.closed":
      // event.data.item is Intercom.Conversation
      break;
  }
});
```

### Webflow

React to website changes, form submissions, and CMS updates.

```typescript
// Form submissions
glue.webflow.onFormSubmission("site-id", (event) => {
  const formData = event.payload;
  // Process form submission
});

// CMS changes
glue.webflow.onCollectionItemCreated("site-id", (event) => {
  const item = event.payload;
  // Sync to database
});

// E-commerce
glue.webflow.onNewOrder("site-id", (event) => {
  const order = event.payload;
  // Process order
});
```

### Streak

Monitor CRM pipeline activity and deal progression.

```typescript
// New deals
glue.streak.onNewBoxCreated("pipeline-key", (event) => {
  const box = event.payload;
  // Initialize deal workflow
});

// Stage changes
glue.streak.onBoxStageChanged("pipeline-key", (event) => {
  const { box, newStage } = event.payload;
  // React to stage progression
});
```

### Slack

Monitor messages and channel activity

```typescript
glue.slack.onNewMessage((event) => {
  const message = event.event;
  console.log(`New message in ${message.channel}: ${message.text}`);
});
```

## Important Notes

- **Registration Timing**: All event handlers must be registered at the top level of your
  application during initialization. You cannot register handlers dynamically after the application
  has started.
