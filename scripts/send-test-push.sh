#!/usr/bin/env bash
# Sends a test push ("Test" / "Push works") through the FCM v1 API.
# Usage: scripts/send-test-push.sh <DEVICE_FCM_TOKEN> [channel]
#   channel (Android): broadcasts (default) | club_war | territory
# Needs gcloud logged in with access to run-conquest-beta. No secrets in this file.
set -euo pipefail
TOKEN="${1:?usage: $0 <DEVICE_FCM_TOKEN> [channel]}"
CHANNEL="${2:-broadcasts}"
PROJECT=run-conquest-beta
ACCESS_TOKEN="$(gcloud auth print-access-token)"
curl -sS -X POST "https://fcm.googleapis.com/v1/projects/${PROJECT}/messages:send" \
  -H "Authorization: Bearer ${ACCESS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d @- <<JSON
{
  "message": {
    "token": "${TOKEN}",
    "notification": { "title": "Test", "body": "Push works" },
    "data": { "type": "BROADCAST" },
    "android": { "notification": { "channel_id": "${CHANNEL}" } },
    "apns": { "payload": { "aps": { "sound": "default" } } }
  }
}
JSON
echo
