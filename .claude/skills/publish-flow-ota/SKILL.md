---
name: publish-flow-ota
description: Use when publishing a flow over the air, testing OTA delivery or ETags, or checking what a live placement currently serves (Studio, the Kopees MCP publish_flow_ota tool, or the REST publish endpoint).
---

# OTA publish and test loop

Publishing changes what real users see. **Get explicit confirmation before publishing to production (`api.kopees.com`).** Local (`localhost:8787`) is fine to publish to while testing.

## 1. Edit
- In Studio (`npm run dev:studio`, http://localhost:5173), or
- through the Kopees MCP tools (`update_element`, `add_screen`, …). Run `validate_flow` first.

## 2. Publish
- Studio: **Publish** in the top bar, then **Publish vN** in the popover, which is the confirmation.
- MCP: `publish_flow_ota` with `confirm: true`.
- REST:
  ```bash
  curl -X POST http://localhost:8787/v1/studio/placements/main_onboarding/publish \
    -H 'Content-Type: application/json' -H 'X-API-Key: dev_studio_key' -d @flow.json
  ```
  In prod the key is read from `~/.config/kopees/studio_api_key`. Never echo it.

## 3. Confirm delivery
```bash
curl -si "http://localhost:8787/v1/flows/main_onboarding?userId=test" | grep -iE 'etag|x-flow-version'
```
The ETag must change. In prod, KV propagation can take about 60 seconds.

## 4. See it on a device
In `examples/expo-demo`, tap **Probe flow**. You should see `source: network` and the new `flowId`/`variantId`. Then tap **Launch onboarding**. If the app shows `cache`, the server returned 304 because nothing changed.

## A/B
Publishing a flow doesn't change its share of users: use **Make live** or **Split users** on Studio's Home (or `set_flow_traffic`), or a campaign. Those change live apps too, so confirm first. Flows are bucketed per `userId`, and people keep the flow they got. Use **New user ID** in the demo panel to land in other buckets.
