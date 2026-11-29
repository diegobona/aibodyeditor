# Editing photos with AI Body Editor

## Use the same settings on several photos

Sign in for batch editing, then select **Choose photos**. Hold Ctrl on Windows or ⌘ on Mac to select several photos. Before starting, you can add or remove photos and drag them into the order you want.

Set the mode or target area, intensity and any extra instructions once. The purple outline on the preview photo is a guide, not a generated result. The edit button shows the total cost, such as **Edit 3 photos · 30 credits**. If you need more credits, the editor shows how many are missing and provides a purchase link.

Click the edit button once. Up to three photos are processed at the same time. Keep the page open and follow the completed and active photo counts. Each finished result appears in its original position. Drag the divider on each result to compare it with your original, or use the expand icon for a larger view. Download individual photos or choose **Download all (ZIP)** to save the finished batch together.

ZIP downloads reuse photos already loaded in the results. Any remaining files download up to three at a time, with progress shown on the download button. If a download stalls or fails, you can retry without generating photos again.

## Focused editing pages

Local update, not yet deployed: selecting **Muscle** on the homepage shows **Athletic build**, **Arms**, **Shoulders** and **Abs**, using the same settings, actions and generation targets as the muscle tool page. The four general modes remain available above the area choices. Switching to another mode clears the muscle target. Single photos and batches use the selected area; the shoulder example selects Shoulders automatically. The mixed shoulders-and-waist example keeps its custom instructions until you choose a specific muscle area.

Skinny Filter, Muscle Generator, Breast Expansion, Waist Slimmer and Leg Lengthener each open with controls for their own editing goal.

In **Try an example**, click a thumbnail to load that example's original photo and settings. You can also select **View example**, then **Use example photo**. The saved example result is labeled separately; changing settings requires a new edit. Loading a sample does not generate an image, use the free trial or spend credits. Select the tool's edit action when ready.

**Use on my photo** keeps your uploaded photo and copies the example settings. If you have no photo or are using a sample, it opens the photo picker so you can select your own.

- `/ai-muscle-generator` shows two real cases: an athletic build and broader shoulders only.
- `/leg-lengthener` shows the dedicated longer-legs case.
- `/waist-slimmer` shows the waist-only case.

Every tool page shares uploads, examples, result comparisons, credits and batch ZIP downloads. Waist Slimmer and Leg Lengthener open with their target already selected at 60/100. Adjust **Waist slimming** or **Leg lengthening**, then select **Slim waist** or **Lengthen legs**. Single photos and batches use the same focused request. Extra instructions are optional: clearing them does not switch to whole-body slimming or add waist slimming to a leg edit. Use Tools to choose another goal.

The waist page shows its waist-only example; the leg page shows its full-body leg-proportion example. Applying a case changes the strength and optional instructions while keeping the page's target. The purple outline is a guide, not the finished result. Review the generated photo and use its comparison before downloading.

**Skinny Filter** starts at 60/100 and targets the waist, abdomen, upper arms and thighs while requesting unchanged height and bust size. **Breast Expansion** starts at 40/100 and targets fullness under the original clothing, with neckline and coverage preserved. Both have dedicated settings and edit actions instead of the general four-mode controls.

**AI Muscle Generator** starts with **Athletic build** at 60/100. Select one of four areas:

- **Athletic build** adjusts shoulders, arms, chest and visible core; select **Add muscle**.
- **Arms** adjusts arm muscles only; select **Build arms**.
- **Shoulders** adjusts shoulder contours only; select **Define shoulders**.
- **Abs** adds definition only to abdominal skin already visible in the original; select **Define abs**. It does not uncover skin or add muscle details to clothing.

Adjust strength and review the displayed credit cost before pressing the selected action. Choose several photos to apply the same target and settings to a batch, then compare the individual results or download the finished batch ZIP. Extra instructions are optional and only refine the selected scope. Clearing them does not remove the target. A saved shoulder example selects **Shoulders**; the athletic example selects **Athletic build**.

Home and Body Editor retain the general four-mode controls and start at Slim 70/100. The upper example strip and lower gallery show each page's relevant cases. Uploading preserves the current settings, and selecting an example does not generate or spend credits.

## Free guest edit and welcome credits

You can generate one successful guest edit per browser without signing in. Afterward, sign in or create an account in the editor dialog. Your current photo, result and settings stay in place. Your account receives 30 welcome credits once (local update, not yet deployed). These are ordinary credits: use them for a fresh edit or for Continue editing. Signing in, registering or loading a continued result does not automatically generate a photo or spend credits.

The editor displays the current balance and the 10-credit generation cost. When the balance is insufficient, **Get credits** opens the credit packs. Closing the dialog returns you to your photos and settings. Opening or downloading an existing result remains available. Repeated login or refresh does not issue another welcome grant. Legacy account-trial grants count as already received. Failed credit-based generations return their original debit.

## Continue editing

After generating a result, choose **Continue editing** beside the result controls to use that image as the next original. You must be signed in with at least 10 credits in your account. This uses the current account balance, including granted credits; it does not require a purchase record. The editor keeps the current mode, intensity and instructions for you to adjust, clears the result panel and returns to the original view on mobile. This action loads the existing file without resizing it; it does not start a generation or spend credits.

Select **Edit Photo** when the next settings are ready. That creates a separate request costing 10 credits, with a fresh balance check. Guests can preview and download their free result, but must sign in with enough credits to continue editing. A signed-in user's previous result remains in My works until deleted or expired. If the balance is insufficient or the result cannot be loaded for continuation, the existing original and result remain available and the action can be retried. This works on both the homepage and the topic-guide editors.

## Output specifications

The local configuration now requests `nano-banana-2` with fixed 4K output for account edits, guest trials, batches and topic tools. The original photo and edit settings are sent through the native Gemini endpoint with `imageConfig.imageSize: "4K"`. A real example returned a 3584 × 4780 JPEG; output dimensions follow the image aspect ratio. These settings are fixed on the server. This change has not been deployed.

The editor no longer shows pixel dimensions, format or file size below a result. My works can still display file details. Download keeps the original generated bytes; the service does not add an unverified HD/4K label or upscale the file during download.

Generated files can be up to 20 MB. Continue editing reuses files up to 10 MB unchanged. Larger results are encoded as a WebP reference within the 10 MB upload limit, retaining the same pixel width and height. This affects only the next edit's input; the saved result and its download remain unchanged.

## Privacy and image deletion

The footer links to `/privacy`, `/terms` and `/deletion`. Sign-in, sign-up and password-reset notices link to the actual policy pages, and My works links directly to image deletion instructions. Privacy and data requests go to `zw83716@gmail.com`, operated under the name AI Body Editor.

Choosing a photo creates a local preview; submitting an edit sends the original and actual editing settings through the configured AI gateway. Original uploads are not archived in the result store. Generated account and guest results expire after 30 days; the deployed hourly cleanup removes expired files of both kinds. Clear photo only resets the editor; confirmed deletion from My works removes the stored result. Task and credit records remain. Copies downloaded or held by independent processing providers are outside that deletion action.

## My works

Choose **Continue editing** on a saved-work card to open the homepage editor with that result as the left input and an empty right result panel. The saved mode and intensity are restored. Extra instructions start empty because prompts are not archived in history. The previous work remains saved. A balance of at least 10 credits is required, including welcome credits; loading itself does not charge, and only the next explicit generation spends credits.

The current tab temporarily carries only an account-bound job reference for up to five minutes. The editor rechecks access and retrieves the original generated file without resizing. If the image is unavailable, choose Try again or upload another photo. Insufficient credits open the existing pack dialog. No generation starts automatically.

While signed in, choose **My works** in the header (or the mobile menu) to view your successful saved results. Each card shows the editing mode, intensity, creation date and expiry date. Open the image for a larger view, download it, or choose Delete and confirm to permanently remove the result. Viewing and downloading do not generate a new edit or use credits; deleting a finished result does not refund its generation cost.

Results are available for 30 days from creation. Download anything you want to keep. Expired results stop being accessible immediately; deployed Cloudflare Workers clean stored files hourly, and visiting My works also cleans the signed-in user's expired results. Guest results are not imported into an account's history. Original uploads remain local and are not archived in My works.

## General editor controls

AI Body Editor uses the same editing foundation on its homepage and topic tools. The homepage uploader is directly below the short title at the top, with ten real editing examples to try. The selected example's saved comparison is beside it on desktop and below it on mobile. Tools opens the dedicated editing pages. The general controls below apply to Home and Body Editor; focused tools use their own target settings described above.

Choose one JPG, PNG or WebP image up to 10 MB. Use a clear, clothed adult portrait that you have permission to edit. Selecting the file creates a local preview; it is sent for processing only when you submit an edit.

Choose a mode:

- **Slim** asks for a slimmer waist, abdomen, upper arms and visible thighs.
- **Muscle** asks for stronger shoulders, arms and chest, with muscle volume under original clothing and abdominal definition where already visible.
- **Proportions** asks for longer-looking legs relative to the torso and a more defined waist within the original frame.
- **Breast** asks for a fuller bust silhouette under existing clothes, retaining neckline and coverage.

Set the **Intensity** slider anywhere from 1 to 100. It starts at 70 for a clearly visible change. Lower values request subtle adjustments and higher values request a dramatic transformation. Arrow keys adjust by one; Home and End select the endpoints. The number describes editing strength, not a body-size percentage or an exact measurement. Results vary with the photo, clothing and requested change. Moving the slider does not generate an image or consume credits; select **Edit Photo** to apply it.

For a more specific request, open **Extra instructions (optional)** and describe what to change, for example: “Only slim my waist; keep my arms and legs unchanged.” Leave it blank to use the selected mode normally. You can enter up to 500 characters. Instructions can limit or replace the preset's body-change target; face, clothing coverage, scene and framing should stay the same. Results still require review. Typing does not generate an edit, and the local outline continues to show the selected mode and intensity. The text stays while changing modes or signing in. On the homepage it also stays when choosing a device photo. Choosing an example replaces it with that case's submitted instructions, or clears it when the case has none; instructions open automatically when present.

After selecting a photo, you can change settings and generate immediately. Optional local outline analysis runs quietly in the background, without a loading indicator or failure message. If analysis succeeds, a gray outline marks the original silhouette and a purple outline shows the selected target. Move Intensity or switch modes to update that target immediately, before generating. You can hide the overlay to see the original clearly or adjust its alignment when needed. These controls are free and do not send your photo for generation.

The outline is a target guide, not a guaranteed prediction of the generated result. Clothing and occlusion affect recognition, and a visible silhouette does not reveal hidden anatomy. If the outline cannot be detected, you can replace the photo or continue with normal generation. Example photos show their saved reference result.

Breast preview limits contour changes to plausible visible torso edges and excludes detected arm paths. Breast mode always shows a purple dashed ellipse marking the approximate chest area alongside the original outline, with a purple target contour when usable side-edge changes are available. The ellipse position is estimated from shoulder and hip landmarks; the model does not specifically segment the chest. Other modes do not show this ellipse. The ellipse grows or shrinks continuously as you move Intensity, indicating the requested strength rather than predicting an exact edited silhouette. Select **Align** to move it with a drag or arrow keys, and **Reset alignment** to restore its position. Changing intensity preserves your aligned position. These controls adjust the local preview only; they do not change generation inputs. A covered boundary cannot be measured precisely from the silhouette, and the preview does not invent it. You can still generate an edit.

Select **Edit Photo** to generate your first guest result free without signing in. The allowance is one successful edit per browser; keep cookies to retain access and quota. If generation fails, the free opportunity is restored, subject to retry limits. Once used, sign in to receive the one-time 30-credit welcome grant (local update, not yet deployed). Your selected original stays available while signing in. Signed-in edits cost 10 credits each; a failed edit returns consumed credits. Changing mode or intensity and generating again is another edit.

While processing, wait for the result instead of submitting again. If the connection is interrupted, check the edit status before starting another edit. Reloading the same browser tab can recover the pending or completed result using its guest cookie or account session without generating another image. After a reload, the result remains downloadable, but the local original is no longer available for side-by-side comparison.

When the result appears, compare it with the original by dragging the comparison handle or using arrow keys. Inspect the face, hands, clothing seams and nearby background lines. The instructions ask to retain these details, but preservation is not guaranteed. Use **Download photo** to save the result or **Edit another photo** to choose a new original.

If the saved result's preview cannot load, select **Reload image**. This retrieves the existing result without generating another image or using credits. The preview keeps its space while loading; comparison becomes available once the image has loaded.

Select **Clear result** beside the result actions to remove it from the editor. Your current original photo, mode, intensity and extra instructions remain in place. This clears the tab's result recovery reference without deleting the saved result from My works, changing credits or restoring a used free edit.

The two clear actions are independent: **Clear photo** in the original panel removes only that original, leaving the result and its download/continue actions available. Your current editing settings remain unchanged.

**Clear result** is also available for the saved reference result when trying an example; it keeps that example's original photo and selected settings.

Submitting sends the original to Rabbit API for processing. The app does not persistently store the uploaded original on its server. Generated results are stored privately and accessed through owner-checked links using your browser guest cookie or account session. Provider processing and retention are separate from this app's result storage.

The homepage starts with an empty upload canvas, Slim at intensity 70 and blank extra instructions. The horizontal **Try an example** strip contains ten actual cases. Selecting a case loads its original photo, mode, exact intensity and submitted instructions, and displays the saved edited image beside the original. No dragging is required. **Only apply settings** defaults off and is disabled until a photo is loaded. Turn it on to keep the current photo and its result while applying a case's settings. Switching the toggle itself changes nothing; it affects the next case selection. Selecting a device photo preserves settings and clears the previous result.

On desktop, original, result and settings sit in one workbench. On mobile, use the **Original** and **Result** tabs with settings below. After generating, the result appears directly with **Download photo**. Changing settings keeps the existing result with a reminder to generate again. Uploading a new original clears the old result. Pending or uncertain edits lock changes until the request is resolved. Topic guides retain their compact editor and comparison handle.

**Choose what to edit** explains all four modes without another photo gallery. Its **Use** links select a mode and return to the uploader while preserving your selected photo. **Check your result before downloading** gives face, clothing and background checks without repeating the comparison portraits.

The ten examples use ten different fictional adult people, including a Black man, a Black woman, an East Asian woman and a white man, with dresses, skirts, shorts and trousers. Scroll the strip or use its arrows to see all ten. Saved case results correspond to the loaded sample and its original settings; changing those settings clears the case result. Applying another recipe with **Only apply settings** enabled never substitutes a different person's result. Browsing examples and toggling this switch never generate an edit; only **Edit Photo** submits using the usual guest allowance or account credits. Source portraits are AI-created; editing results come from the same editing pipeline as the tool and are only resized and compressed for display.

Each guide retains its own photo advice and FAQs while using the same editor. On desktop, open Tools to choose a guide. On mobile, open the main menu and select the guide there.


The **Actual results from this editor** gallery below the workbench displays all ten cases in four desktop columns, two tablet columns and one mobile column. Each card has an original/actual comparison slider, mode, intensity, any submitted instructions and **Try**. Drag the handle or use keyboard arrows, Home and End to inspect the difference. **Try** returns to the editor and loads that case's photo, mode, intensity and instructions. It never generates or consumes the guest allowance. Pending/uncertain edits disable Try. The workbench itself continues to display its result directly. The two Breast examples are labelled **Breast · Fuller** and **Breast · Subtle** in the top strip.


**Only apply settings** appears only in the top strip and affects top thumbnail selections. Gallery Try always loads the case photo and recipe, regardless of that switch. The top option is disabled without a loaded photo or during pending/uncertain edits. Toggling alone changes no photo or result.

**Edit Photo** submits the mode, intensity and instructions currently shown in the editor. Changing mode clears instructions inherited automatically from a sample so its old body-change request cannot override the new mode. Instructions you write yourself stay in place. A saved example is cleared as soon as you change its recipe; select Edit Photo to obtain a result for the new settings.

Starting generation clears the saved example from the result pane. Pending edits show progress and the submitted mode/strength. If the connection is interrupted, the pane says **No new result yet** and offers the existing **Check edit status** action instead of showing the old sample as the result. Recovery reuses the original request and settings. A successful result shows the returned image and its mode/strength; inspect it before downloading.

The top example strip scrolls slowly through the cases without a visible scrollbar, reversing at either end. Hovering over it, focusing a case, or processing an edit pauses the movement. The arrow buttons and touch scrolling remain available. Automatic movement is disabled when your device requests reduced motion.

Use **Clear photo** beside **Choose another photo** to remove the current photo and result from the editor and return to the upload area. This does not generate an edit or use credits. Clearing is disabled while an edit is processing or awaiting status recovery.

Before a photo is loaded, hover over or focus the disabled top **Only apply settings** option to see its upload prerequisite.

Changing a saved case's mode, intensity or extra instructions clears its displayed result immediately and prompts you to select **Edit Photo**. The original photo and adjustable outline remain available. Returning to the old values does not restore the saved image; selecting the case again does. Parameter changes do not generate an image or use credits.

The header uses the purple body-contour mark and a compact wordmark. The homepage keeps its H1 while reducing its visual size and top spacing. On desktop, the editor adapts to the viewport height so its photo panels, bottom information and Edit Photo action fit in the first screen. Photo replacement and clearing sit in the Original panel header so they do not cover the portrait. The settings area scrolls internally when needed; mobile retains its Original/Result tabs and natural page scrolling.
