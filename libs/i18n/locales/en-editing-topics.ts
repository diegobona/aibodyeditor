/** Original copy for intent-specific entry points; all use the same photo editor. */
export const enEditingTopics = {
  muscleGenerator: {
    keyword: 'AI muscle generator',
    // Disabled anonymous-trial copy: metadata: { title: 'AI Muscle Generator – Add Muscle to Your Photo Free Online', description: 'Try the AI muscle generator free online with no sign up for your first edit. Add shoulder, arm or chest definition to a clothed photo, then download.' },
    metadata: { title: 'AI Muscle Generator – Add Muscle to Your Photo Free Online', description: 'Sign up for 15 free credits to try the AI muscle generator online. Add shoulder, arm or chest definition to a clothed photo, then download.' },
    breadcrumb: 'AI Muscle Generator',
    // Disabled anonymous-trial copy: hero: { title: 'AI Muscle Generator', subtitle: 'Choose an athletic build or focus on your arms, shoulders or abs.', note: 'Clothed adult photos · Adjustable intensity · One free guest edit' },
    hero: { title: 'AI Muscle Generator', subtitle: 'Choose an athletic build or focus on your arms, shoulders or abs.', note: 'Clothed adult photos · Adjustable intensity · 15 credits at sign-up' },
    beforeAfter: {
      title: 'AI muscle generator before and after',
      beforeLabel: 'Before: original portrait',
      afterLabel: 'After: AI muscle edit',
      beforeAlt: 'Before AI muscle generator edit: adult man in a green T-shirt and gray shorts standing on a running track',
      afterAlt: 'After AI muscle generator edit: the same man with broader shoulders, fuller arms and chest under his green T-shirt',
      caption: 'An actual Muscle-mode result at intensity 90/100, shown beside its sample original. Compare the shoulder width, sleeves and chest silhouette while checking the face, clothing and track lines. This is one example, not a guaranteed result for every photo.'
    },
    examples: { title: 'Real muscle and shoulder edits', description: 'Compare two real results: an athletic build and a shoulders-only edit.' },
    what: {
      title: 'Choose where to add muscle',
      paragraphs: [
        'Start with Athletic build at 60/100, or select Arms, Shoulders or Abs. The selected area controls the edit without a written prompt. Nothing generates until you press the edit button.',
        'Athletic build adds definition to the shoulders, arms, chest and visible core. Arms and Shoulders target those areas only. Abs works on abdominal skin already visible in the original; it does not uncover skin or draw muscles onto clothing.',
        'Upload one portrait or select several for a batch. Choose the area and strength once, review the displayed credit cost, then apply those settings to your selected photos.',
        'Use either real example to try an athletic build or a shoulders-only edit. Compare the generated result with your original, checking the face, clothing and background before downloading.'
      ],
      linkBefore: 'Use the ', linkAfter: ' homepage to explore all editing tools and examples.',
      sibling: { key: 'waistSlimmer', before: 'For a waist-only edit, use the ', after: '.' }
    },
    howTo: {
      title: 'How it works: AI muscle generator in 3 steps',
      steps: [
        { title: 'Choose your photos', description: 'Select one or several JPG, PNG or WebP photos, up to 10 MB each. Keep the intended edit area clearly visible.' },
        { title: 'Choose an area and strength', description: 'Select Athletic build, Arms, Shoulders or Abs, then adjust strength from 1 to 100. Extra instructions are optional.' },
        { title: 'Generate and download', description: 'Review the credit cost, then select Add muscle, Build arms, Define shoulders or Define abs. Compare each result and download one photo or the batch ZIP.' }
      ]
    },
    tips: {
      title: 'Get a clearer muscle edit',
      items: [
        { title: 'Show the area clearly', description: 'Avoid cropped shoulders, crossed arms and bulky layers over the target area. Abs requires the abdomen to be visible already.' },
        { title: 'Start with a moderate strength', description: 'Use a lower value for a subtle change. The purple outline is a guide; generate a result to see the actual edit.' },
        { title: 'Review the full photo', description: 'Check the face, sleeves, fabric folds and background as well as the edited area.' }
      ]
    },
    faq: { title: 'AI muscle generator questions', items: [
      // Disabled anonymous-trial copy: { question: 'Is the AI muscle generator free? Do I need to sign up?', answer: 'Your first successful guest edit is free without sign-up. Register to receive 20 welcome credits. Batch editing requires an account and enough credits for the selected photos.' },
      { question: 'Is the AI muscle generator free? Do I need to sign up?', answer: 'Register to receive 15 welcome credits. Each photo edit costs 10 credits and requires sign-in. Batch editing requires an account and enough credits for the selected photos.' },
      { question: 'Can I edit only my arms, shoulders or abs?', answer: 'Yes. Select Arms, Shoulders or Abs directly. Extra instructions can refine the selected area but are not needed to choose it. Abs only defines abdominal skin already visible in the original.' },
      { question: 'What does strength control?', answer: 'The 1–100 slider sets the requested amount of change. It is not a body measurement or a percentage of muscle gain. Compare the generated result with your original; the purple outline is only a guide.' },
      { question: 'Are my photos saved?', answer: 'The original is sent for processing only when you generate and is not persistently stored by this site. Results are stored privately for a limited time. Signed-in users can delete them in My works; see the Privacy Policy for processing and retention details.' }
    ] },
    related: { description: 'Choose an athletic build or focus on arms, shoulders or abs.' }
  },
  legLengthener: {
    keyword: 'leg lengthener',
    metadata: { title: 'Leg Lengthener | Edit Leg Proportions in Your Photos', description: 'Lengthen legs in full-body photos with a focused AI editor. Adjust the strength, preserve body width, compare results and edit one photo or a batch.' },
    breadcrumb: 'Leg Lengthener',
    // Disabled anonymous-trial copy: hero: { title: 'Leg Lengthener', subtitle: 'Lengthen leg proportions without slimming your waist. Choose a full-body photo to start.', note: 'Full-body clothed photos · Leg-focused editing · One free guest edit' },
    hero: { title: 'Leg Lengthener', subtitle: 'Lengthen leg proportions without slimming your waist. Choose a full-body photo to start.', note: 'Full-body clothed photos · Leg-focused editing · 15 credits at sign-up' },
    examples: { title: 'Real longer-legs edit', description: 'Compare the original photo with its longer-legs edit. Try the photo and exact settings, then adapt them to your own photo.' },
    what: {
      title: 'Edit leg proportions in context',
      paragraphs: [
        'This tool targets leg-to-torso proportions from the first edit. Its instructions preserve waist, hip, chest and arm widths without adding a slimming effect. Start at 60/100 and adjust the leg-lengthening strength; you do not need to select an example or write a prompt.',
        'Use a full-body portrait with the feet and enough ground visible. The relationship between the waist, knees, ankles and shoes helps you assess the edit. A tight crop at the knees hides information that is useful for judging leg length. Sitting, bending a knee or pointing a foot toward the camera changes the visible proportions too; consider whether another pose is a better starting photograph.',
        'Clothing affects how a length change reads. A skirt shows different landmarks from long trousers, while a high waistband already creates a longer-looking leg line. Keep the existing outfit in your instructions and review hems, trouser seams and footwear after generation. A request to retain the upper body can make the intended change clearer, but it does not guarantee that every other pixel will remain identical.',
        'Try the full-body example or apply its settings to your own photos. The saved comparison is a real previous result. The purple outline is a guide, not a generated result. Select Lengthen legs to generate, then compare the complete portrait.'
      ],
      linkBefore: 'The ', linkAfter: ' homepage has the complete gallery and all four mode choices.',
      sibling: { key: 'bodyEditor', before: 'For a wider explanation of silhouette and pose choices, see the ', after: ' guide.' }
    },
    howTo: {
      title: 'How to try the leg lengthener',
      steps: [
        { title: 'Choose a full-body photo', description: 'Upload a clothed adult portrait in JPG, PNG or WebP, up to 10 MB. Include the shoes and some ground so you can evaluate proportions and framing together.' },
        { title: 'Set the leg lengthening', description: 'Adjust the strength. Leg proportions are already selected; waist and body widths are preserved in the request. Extra instructions are optional.' },
        { title: 'Generate and compare', description: 'Select Lengthen legs after reviewing the credit cost. Compare knees, shoes and the ground line, then download one photo or the finished batch as a ZIP.' }
      ]
    },
    tips: {
      title: 'What to check in a leg-length edit',
      items: [
        { title: 'Keep the whole frame visible', description: 'A believable proportion change needs room in the image. Review the space above the head and below the shoes rather than judging a cropped close-up of the legs alone.' },
        { title: 'Inspect garment details', description: 'Look at skirt hems, knee placement and trouser folds. A proportion edit can affect how clothing appears to hang. These details help you decide whether to lower the requested strength.' },
        { title: 'Review perspective', description: 'Ground tiles, steps and nearby people provide context for height and scale. Check those features alongside the edited figure. Camera perspective can explain an unusual starting proportion before any edit is applied.' }
      ]
    },
    faq: { title: 'Leg lengthener questions', items: [
      { question: 'Will the tool also slim my waist?', answer: 'No waist-slimming goal is included. Every request targets leg proportions and asks to preserve waist, hip, chest and arm widths, even with extra instructions left blank. Review the generated image for unintended changes.' },
      { question: 'Does intensity set a specific number of centimetres?', answer: 'No. Intensity is a strength from 1 to 100. It is not a measurement, a height calculator or an exact percentage of leg extension. The final appearance depends on the source photo and the generated edit.' },
      { question: 'Can I use a seated or cropped photo?', answer: 'You can submit a supported photo, but a clear standing full-body image makes this particular goal easier to assess. If the feet or most of the legs are missing, choose another original to judge the result more usefully.' },
      // Disabled anonymous-trial copy: { question: 'Will selecting a case use my free edit?', answer: 'No. Loading a case and changing settings do not generate an image. Only selecting Lengthen legs starts a new generation under the existing guest or account credit rules.' }
      { question: 'Will selecting a case use my free edit?', answer: 'No. Loading a case and changing settings do not generate an image. Only selecting Lengthen legs starts a new generation after signing in, using account credits.' }
    ] },
    related: { description: 'Longer-looking legs, full-body framing and leg-to-torso balance.' }
  },
  waistSlimmer: {
    keyword: 'waist slimmer',
    metadata: { title: 'Waist Slimmer | Focused Waist Photo Edits & Examples', description: 'Slim your waist with a focused AI photo editor. Adjust waist slimming, preserve other body areas, compare results and edit one photo or a batch.' },
    breadcrumb: 'Waist Slimmer',
    // Disabled anonymous-trial copy: hero: { title: 'Waist Slimmer', subtitle: 'Slim your waist only. Keep arms, legs, hips and chest out of the edit.', note: 'Clothed adult portraits · Waist-only editing · One free guest edit' },
    hero: { title: 'Waist Slimmer', subtitle: 'Slim your waist only. Keep arms, legs, hips and chest out of the edit.', note: 'Clothed adult portraits · Waist-only editing · 15 credits at sign-up' },
    examples: { title: 'Real waist-only edit', description: 'Compare the waist before and after. Try the example photo or use its settings on your own.' },
    what: {
      title: 'Make a waist-only request',
      paragraphs: [
        'This tool targets the waist from the first edit. Every request asks to preserve the arms, legs, hips, shoulders and chest. Start at 60/100 and adjust the waist-slimming strength; no example or written instruction is required.',
        'Choose an original where the waist is visible beneath the existing outfit. A relaxed standing pose with the arms slightly away from the torso can show the area clearly. An arm, handbag or bulky jacket covering the waist may leave less context for the edit. A side bend or twisted pose also affects the visible outline; consider the original posture when deciding what you want to change.',
        'Optional instructions can refine the waist adjustment, such as a subtler change under the same shirt. Clearing them does not remove the waist-only target. For arms, hips or an overall silhouette change, choose another tool from Tools.',
        'After generation, check the waist together with the shirt, waistband and surroundings. Look for fabric folds that no longer make sense, a curved wall edge or an altered hand near the body. The editor requests preservation of identity, pose and clothing coverage, and the result still needs your review. An edited portrait is a visual change to a photo, not a record of weight loss or a prediction of a physical outcome.'
      ],
      linkBefore: 'Visit the ', linkAfter: ' homepage for the full editor and every real example.',
      sibling: { key: 'skinnyFilter', before: 'For waist, abdomen, arm and thigh slimming, use the ', after: ' tool.' }
    },
    howTo: {
      title: 'How to use the waist slimmer',
      steps: [
        { title: 'Select your original', description: 'Upload a clothed adult portrait in JPG, PNG or WebP, up to 10 MB. Show the waist clearly and leave some background on both sides of the body.' },
        { title: 'Set the waist slimming', description: 'Adjust the strength for a subtle or stronger waist change. The target is already fixed to the waist. The purple outline is a guide, not the final result.' },
        { title: 'Generate and compare', description: 'Select Slim waist after reviewing the credit cost. Compare the waist, sleeves and background, then download one photo or the finished batch as a ZIP.' }
      ]
    },
    tips: {
      title: 'Keep a focused waist edit readable',
      items: [
        { title: 'Check the unchanged areas', description: 'Preserving arms, legs, hips, shoulders and chest is built into this tool. Review those areas in the output as carefully as the waist itself.' },
        { title: 'Use the outfit as context', description: 'A waistband, side seam or tucked shirt helps you assess the requested change. Do not assume a narrower outline also means that garment folds and fit have been preserved correctly.' },
        { title: 'Avoid judging one small crop', description: 'Review the full portrait before sharing. A waist can look different when viewed alone than it does beside the shoulders, hips and pose. Keep the original available while assessing that overall balance.' }
      ]
    },
    faq: { title: 'Waist slimmer questions', items: [
      { question: 'How is this different from the general Slim mode?', answer: 'This tool always requests a waist-only adjustment. General Slim can also narrow arms and thighs. Here, clearing extra instructions keeps the waist-only target for both single photos and batches.' },
      { question: 'Can I keep my arms and legs the same size?', answer: 'That preservation request is included automatically. Review the generated result: AI editing cannot guarantee that every unrelated detail stays identical.' },
      { question: 'Is the waist example a live preview of my settings?', answer: 'No. It is a saved result made with the example’s original recipe. Changing strength or extra instructions clears that preview. Select Slim waist to generate using your current settings.' },
      { question: 'Does clearing a preview delete the saved work?', answer: 'Clear result removes the right-side preview from the editor, while Clear photo removes the left original. They are independent. Deleting a saved generated image is a separate action in My works.' }
    ] },
    related: { description: 'Waist-only instructions, clothing checks and focused Slim edits.' }
  }
};
