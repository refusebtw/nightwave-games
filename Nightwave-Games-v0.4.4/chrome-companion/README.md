# Nightwave F95Zone Chrome Companion

This extension sends artwork from an F95Zone thread you are already viewing in Chrome to the Nightwave Games app running on the same Windows PC.

## One-time setup

1. In Nightwave Games, open Bulk Artwork Manager and click **Show pairing token**.
2. Open Chrome and visit `chrome://extensions`.
3. Enable **Developer mode**.
4. Choose **Load unpacked** and select the `chrome-companion` folder opened by Nightwave.
5. Open the extension's **Details → Extension options** page and paste the pairing token.
6. In Chrome, use your normal F95Zone sign-in and browser configuration.

## Import artwork

1. In Nightwave Bulk Artwork Manager, click **Open next missing game in Chrome**.
2. On F95Zone, open the correct game thread.
3. Click **Send artwork to Nightwave** in the lower-right corner of the page.
4. Repeat for other games. Nightwave receives the artwork and displays it in the review list.
5. Select the artwork you want and click **Apply selected covers**.

The extension only runs on F95Zone thread pages. It reads the page title and Open Graph cover image, downloads that image from an F95Zone host, and sends the image to the local Nightwave app. It does not read or export browser cookies, passwords, or other site data.

The local receiver binds only to `127.0.0.1:32179` and requires the pairing token. The token is stored in the Nightwave user-data directory. Keep it private.
