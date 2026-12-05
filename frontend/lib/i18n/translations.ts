import type {
  ComplaintCategory,
  ComplaintPriority,
  ComplaintStatus,
  Department,
  Role,
} from "@/lib/client/contract";

export type AppLanguage = "en" | "kn";

export const TRANSLATIONS = {
  en: {
    // Brand & Global
    brandTagline: "Say it. Fix it. Prove it.",
    workspace: "Workspace",
    signOut: "Sign out",
    offlineAlert: "You are offline. Reconnect to submit changes.",
    evidenceIntegrity: "Evidence Integrity",
    evidenceIntegrityDesc:
      "All photos record GPS telemetry, server timestamps, and SHA-256 + perceptual hashes.",
    languageLabel: "Language",
    switchToKannada: "ಕನ್ನಡ",
    switchToEnglish: "EN",
    loading: "Loading...",
    retry: "Retry",
    refresh: "Refresh",
    all: "All",
    photoUnavailable: "Photo unavailable",
    back: "Back",

    // Navigation
    navCitizenComplaints: "My Complaints",
    navCitizenReport: "Report Issue",
    navProfile: "Profile",
    navContractorJobs: "Assigned Jobs",
    navOfficerQueue: "Ward Queue",
    navAccountability: "Accountability",
    navAdminPanel: "Admin Panel",

    // Login & Portals
    selectPortal: "Select Portal",
    signIn: "Sign in",
    createAccount: "Create account",
    emailAddress: "Email address",
    password: "Password",
    fullName: "Full name",
    continueWithGoogle: "Continue with Google",
    orContinueWith: "Or continue with",
    signInTo: "Sign in to",
    createAccountFor: "Create account for",
    backToPortals: "All role portals",

    // Citizen Dashboard
    citizenHeroPill: "Citizen Service Portal · Live Geo-Tagged Evidence",
    citizenHeroTitle: "My Civic Complaints",
    citizenHeroDesc:
      "Report issues with automatic AI department routing & GPS ward mapping, vote on nearby civic problems, and verify repairs.",
    reportNewIssue: "Report New Issue",
    activeInWard: "Active in Ward",
    ongoingInspection: "Ongoing inspection or repair",
    awaitingYourReply: "Awaiting Your Reply",
    confirmOrDispute: "Confirm or dispute repair",
    noPendingConfirm: "No pending confirmations",
    verifiedClosed: "Verified Closed",
    officerClosedAudited: "Officer closed & audited",
    filterAll: "All",
    filterAwaiting: "Awaiting reply",
    filterInProgress: "In progress",
    filterVerified: "Verified",
    noComplaintsYet: "No complaints reported yet",
    noComplaintsYetDesc:
      "Tap Report New Issue to capture a live geo-tagged camera photo of a road, drainage, footpath, or streetlight issue.",
    noComplaintsFilter: "No complaints in this filter",
    noComplaintsFilterDesc: "Try switching filters above to view your other reported issues.",
    confirmOrDisputeAction: "Confirm or dispute repair",
    viewDetails: "View details",

    // Nearby Issues & Voting
    communityPriorityFeed: "Community Priority Feed",
    nearbyIssuesTitle: "Nearby Reported Issues",
    nearbyIssuesDesc:
      "Vote once every 7 days on unresolved civic problems to raise repair priority (1 vote = Low, 2 = Medium, 3+ = High).",
    allWards: "All Wards",
    noNearbyTitle: "No nearby issues reported yet",
    noNearbyDesc:
      "Reported issues in this ward will appear here so neighbors can upvote priority.",
    citizenSupportSingular: "citizen support",
    citizenSupportPlural: "citizen supports",
    supportIssue: "Support Issue",
    votedCooldown: "Voted (7d lock)",
    resolvedClosed: "Resolved",
    submittingVote: "Voting...",

    // Performance Ratings
    performanceRatingsEyebrow: "Transparent Accountability",
    wardContractorRatingsTitle: "Ward & Contractor Performance Ratings",
    wardContractorRatingsDesc:
      "Automatically computed from verified completions, SLA deadlines, and citizen feedback. Shows 'Insufficient data' below 3 verified completions.",
    insufficientData: "Insufficient data",
    wardRating: "Ward Rating",
    contractorRating: "Contractor Rating",
    verifiedMetric: "Verified",
    avgTimeMetric: "Avg Time",
    onTimeMetric: "On-Time",
    satisfactionMetric: "Satisfaction",
    overdueLabel: "Overdue",
    disputedLabel: "Disputed",
    noCompletedRepairsYet: "No completed repairs yet — score publishes after",
    verifiedCompletionsUnit: "verified completions.",

    // Citizen Report Page
    reportEyebrow: "Citizen Service Portal",
    reportTitle: "Report a Civic Issue",
    reportDesc:
      "Submit a live camera photo with verified GPS location for ward officer dispatch.",
    stepPrivacy: "Privacy & Guidelines",
    stepCameraDetails: "Live Photo & Details",
    howVerificationWorks: "How Evidence Verification Works",
    consentAcceptText:
      "I understand how this photo and GPS verification data will be used and want to proceed to live camera capture.",
    continueToCamera: "Continue to camera",
    shortTitleLabel: "Short title",
    shortTitlePlaceholder: "e.g. Deep pothole outside bus stop",
    descLabel: "Description & landmark",
    descPlaceholder: "Describe the problem and nearby street/building landmark...",
    categoryLabel: "Issue category (AI auto-classifies photo on submit)",
    wardLabel: "Municipal ward (auto-resolved from GPS or pick fallback)",
    autoDetectWardOpt: "Auto-detect ward from GPS coordinates",
    liveCameraEvidence: "Live camera evidence",
    retakePhoto: "Retake camera photo",
    openLiveCamera: "Open live camera",
    capturePhoto: "Capture geo-tagged photo",
    submitComplaint: "Submit complaint",
    submittingComplaint: "Submitting complaint...",
    complaintSubmitted: "Complaint Submitted",
    trackProgress: "Track complaint progress",
    submitAnother: "Report another issue",

    // Kannada Voice Input / Output
    voiceCardEyebrow: "Kannada Voice Intake",
    voiceCardTitle: "Speak Your Complaint in Kannada",
    voiceCardDesc:
      "Speak naturally in Kannada (or mixed Kannada/English). NagarPramaan converts speech into a structured complaint, classifies the department, and reads back confirmation.",
    startKannadaVoice: "Speak in Kannada",
    stopListening: "Stop listening",
    listeningSpeakNow: "Listening in Kannada (kn-IN)... speak now",
    recordVoiceFallback: "Record audio",
    stopAudioRecording: "Stop recording",
    voiceTranscriptLabel: "Spoken Kannada / Voice Transcript",
    voiceTranscriptPlaceholder:
      "Speak into the mic or type/paste spoken Kannada here, e.g. ಇಂದಿರಾನಗರ ಬಸ್ ನಿಲ್ದಾಣದ ಹತ್ತಿರ ರಸ್ತೆಯಲ್ಲಿ ದೊಡ್ಡ ಗುಂಡಿ ಇದೆ",
    convertToStructured: "Convert to Structured Complaint",
    convertingVoice: "Converting...",
    sampleKannadaLabel: "Quick Kannada voice samples:",
    structuredPreviewTitle: "Structured Complaint Ready",
    detectedCategory: "Detected Category",
    suggestedDepartment: "Suggested Department",
    extractedLandmark: "Landmark",
    applyToForm: "Applied to form",
    listenInKannada: "Listen in Kannada",
    readAloudLabel: "Listen",
    stopSpeaking: "Stop audio",
    voicePlaybackDone: "Voice playback active",
    speechUnsupportedNote:
      "Live speech recognition uses your browser microphone; you can also record audio or type Kannada directly to test conversion.",

    // Citizen Complaint Detail
    backToMyComplaints: "Back to my complaints",
    citizenCaseTracker: "Citizen Case Tracker",
    reportedDescription: "Reported Description",
    evidencePhotosVerification: "Evidence Photos & Verification",
    verificationProgress: "Verification Progress",
    confirmRepairTitle: "Confirm Completed Repair",
    qualityRatingLabel: "Repair quality rating (1-5 stars)",
    submitFeedback: "Submit feedback",

    // Officer Portal
    officerHeroPill: "Ward Officer Inspection Desk",
    officerHeroTitle: "Ward Dispatch & Verification",
    officerHeroDesc:
      "Filter by AI-assigned department or ward, dispatch contractors with SLA deadlines, handle overdue disputes, and correct classifications.",
    allDepartments: "All Depts",
    allVisibleWards: "All Visible Wards",
    assignWork: "Assign Work",
    reviewCase: "Review Case",
    wardPerformanceTitle: "Ward Performance Rating",
    manualReviewTab: "Manual review",
    disputesTab: "Disputes",
    overdueTab: "Overdue",

    // Contractor Portal
    contractorHeroPill: "Contractor Field Operations",
    contractorHeroTitle: "Assigned Work Orders",
    contractorHeroDesc:
      "Track work order priority & SLA deadlines, capture BEFORE and same-spot AFTER repair evidence, and monitor citizen verification status.",
    syncJobs: "Sync Jobs",
    myContractorPerformanceTitle: "My Contractor Performance Rating",
    pendingCapture: "Pending Capture",
    reworkRequired: "Rework Required",
    awaitingClosure: "Awaiting Closure",
    openWorkOrder: "Open Work Order",

    // Admin Portal
    adminHeroPill: "Restricted Administration",
    adminHeroTitle: "Governance & Role Controls",
    adminHeroDesc:
      "Configure municipal ward geo-boundaries & keywords, manage officer/contractor role authorizations, and audit ward accountability.",
    municipalWardsTitle: "Municipal Wards",

    // Profile
    accountProfileTitle: "Account Profile",
    accountProfileDesc:
      "Your verified NagarPramaan identity, role permissions, and portal settings.",
    saveProfile: "Save changes",

    // Nearby Citizen Verification
    nearbyAlertsTitle: "Nearby Repair Verification Alerts",
    nearbyAlertsDesc:
      "Repairs completed near your location need independent confirmation or dispute from nearby residents.",
    markAllRead: "Mark all read",
    verifyRepairAction: "Verify Repair",
    verifiedAlreadyBadge: "Nearby Verified",
    nearbyConsensusLabel: "Community Verification",
    independentVerifyTitle: "Independent Nearby Citizen Verification",
    independentVerifyDesc:
      "Inspect the original complaint, BEFORE photo, and AFTER repair evidence below. Your independent confirmation or dispute helps verify work quality beyond the original complainant.",
    fixedBtn: "Fixed",
    partialBtn: "Partially fixed",
    notFixedBtn: "Not fixed",
    submitVerification: "Submit independent verification",
  },
  kn: {
    // Brand & Global
    brandTagline: "ಹೇಳಿ. ಸರಿಪಡಿಸಿ. ಸಾಬೀತುಪಡಿಸಿ.",
    workspace: "ಕಾರ್ಯಕ್ಷೇತ್ರ",
    signOut: "ಲಾಗ್ ಔಟ್",
    offlineAlert: "ನೀವು ಆಫ್‌ಲೈನ್‌ನಲ್ಲಿದ್ದೀರಿ. ಬದಲಾವಣೆಗಳನ್ನು ಸಲ್ಲಿಸಲು ಮರುಸಂಪರ್ಕಿಸಿ.",
    evidenceIntegrity: "ಸಾಕ್ಷ್ಯ ದೃಢತೆ",
    evidenceIntegrityDesc:
      "ಎಲ್ಲಾ ಫೋಟೋಗಳು GPS ಸ್ಥಳ, ಸರ್ವರ್ ಸಮಯ ಮತ್ತು SHA-256 + ಪರ್ಸೆಪ್ಚುಯಲ್ ಹ್ಯಾಶ್ ದಾಖಲಿಸುತ್ತವೆ.",
    languageLabel: "ಭಾಷೆ",
    switchToKannada: "ಕನ್ನಡ",
    switchToEnglish: "EN",
    loading: "ಲೋಡ್ ಆಗುತ್ತಿದೆ...",
    retry: "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ",
    refresh: "ರಿಫ್ರೆಶ್",
    all: "ಎಲ್ಲಾ",
    photoUnavailable: "ಫೋಟೋ ಲಭ್ಯವಿಲ್ಲ",
    back: "ಹಿಂದಕ್ಕೆ",

    // Navigation
    navCitizenComplaints: "ನನ್ನ ದೂರುಗಳು",
    navCitizenReport: "ದೂರು ದಾಖಲಿಸಿ",
    navProfile: "ಪ್ರೊಫೈಲ್",
    navContractorJobs: "ನಿಯೋಜಿತ ಕೆಲಸಗಳು",
    navOfficerQueue: "ವಾರ್ಡ್ ಸರದಿ",
    navAccountability: "ಹೊಣೆಗಾರಿಕೆ",
    navAdminPanel: "ಆಡಳಿತ ಫಲಕ",

    // Login & Portals
    selectPortal: "ಪೋರ್ಟಲ್ ಆಯ್ಕೆಮಾಡಿ",
    signIn: "ಸೈನ್ ಇನ್",
    createAccount: "ಖಾತೆ ರಚಿಸಿ",
    emailAddress: "ಇಮೇಲ್ ವಿಳಾಸ",
    password: "ಪಾಸ್‌ವರ್ಡ್",
    fullName: "ಪೂರ್ಣ ಹೆಸರು",
    continueWithGoogle: "Google ಮೂಲಕ ಮುಂದುವರಿಯಿರಿ",
    orContinueWith: "ಅಥವಾ ಇದರ ಮೂಲಕ",
    signInTo: "ಸೈನ್ ಇನ್:",
    createAccountFor: "ಖಾತೆ ರಚಿಸಿ:",
    backToPortals: "ಎಲ್ಲಾ ಪೋರ್ಟಲ್‌ಗಳು",

    // Citizen Dashboard
    citizenHeroPill: "ನಾಗರಿಕ ಸೇವಾ ಪೋರ್ಟಲ್ · ನೇರ ಜಿಯೋ-ಟ್ಯಾಗ್ ಸಾಕ್ಷ್ಯ",
    citizenHeroTitle: "ನನ್ನ ನಾಗರಿಕ ದೂರುಗಳು",
    citizenHeroDesc:
      "AI ಇಲಾಖೆ ವರ್ಗೀಕರಣ ಮತ್ತು GPS ವಾರ್ಡ್ ಮ್ಯಾಪಿಂಗ್ ಮೂಲಕ ದೂರು ಸಲ್ಲಿಸಿ, ಹತ್ತಿರದ ಸಮಸ್ಯೆಗಳಿಗೆ ಮತ ನೀಡಿ ಮತ್ತು ದುರಸ್ತಿಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.",
    reportNewIssue: "ಹೊಸ ದೂರು ದಾಖಲಿಸಿ",
    activeInWard: "ವಾರ್ಡ್‌ನಲ್ಲಿ ಸಕ್ರಿಯ",
    ongoingInspection: "ಪರಿಶೀಲನೆ ಅಥವಾ ದುರಸ್ತಿ ನಡೆಯುತ್ತಿದೆ",
    awaitingYourReply: "ನಿಮ್ಮ ಪ್ರತಿಕ್ರಿಯೆಗಾಗಿ ಕಾಯುತ್ತಿದೆ",
    confirmOrDispute: "ದುರಸ್ತಿ ದೃಢೀಕರಿಸಿ ಅಥವಾ ಆಕ್ಷೇಪಿಸಿ",
    noPendingConfirm: "ಬಾಕಿ ಇರುವ ದೃಢೀಕರಣಗಳಿಲ್ಲ",
    verifiedClosed: "ಪರಿಶೀಲಿಸಿ ಮುಚ್ಚಲಾಗಿದೆ",
    officerClosedAudited: "ಅಧಿಕಾರಿಯಿಂದ ಮುಚ್ಚಲ್ಪಟ್ಟ ಮತ್ತು ಆಡಿಟ್ ಆದವು",
    filterAll: "ಎಲ್ಲಾ",
    filterAwaiting: "ಪ್ರತಿಕ್ರಿಯೆಗಾಗಿ ಕಾಯುತ್ತಿದೆ",
    filterInProgress: "ಪ್ರಗತಿಯಲ್ಲಿದೆ",
    filterVerified: "ಪರಿಶೀಲಿತ",
    noComplaintsYet: "ಇನ್ನೂ ಯಾವುದೇ ದೂರು ದಾಖಲಾಗಿಲ್ಲ",
    noComplaintsYetDesc:
      "ರಸ್ತೆ, ಚರಂಡಿ, ಪಾದಚಾರಿ ಮಾರ್ಗ ಅಥವಾ ಬೀದಿ ದೀಪ ಸಮಸ್ಯೆಯ ನೇರ GPS ಫೋಟೋ ತೆಗೆಯಲು 'ಹೊಸ ದೂರು ದಾಖಲಿಸಿ' ಒತ್ತಿರಿ.",
    noComplaintsFilter: "ಈ ಫಿಲ್ಟರ್‌ನಲ್ಲಿ ದೂರುಗಳಿಲ್ಲ",
    noComplaintsFilterDesc: "ಇತರ ದೂರುಗಳನ್ನು ನೋಡಲು ಮೇಲಿನ ಫಿಲ್ಟರ್ ಬದಲಾಯಿಸಿ.",
    confirmOrDisputeAction: "ದುರಸ್ತಿ ದೃಢೀಕರಿಸಿ / ಆಕ್ಷೇಪಿಸಿ",
    viewDetails: "ವಿವರಗಳನ್ನು ನೋಡಿ",

    // Nearby Issues & Voting
    communityPriorityFeed: "ಸಮುದಾಯ ಆದ್ಯತಾ ಪಟ್ಟಿ",
    nearbyIssuesTitle: "ಹತ್ತಿರದ ವರದಿಯಾದ ಸಮಸ್ಯೆಗಳು",
    nearbyIssuesDesc:
      "ಬಗೆಹರಿಯದ ನಾಗರಿಕ ಸಮಸ್ಯೆಗಳ ಆದ್ಯತೆ ಹೆಚ್ಚಿಸಲು 7 ದಿನಕ್ಕೊಮ್ಮೆ ಮತ ನೀಡಿ (1 ಮತ = ಕಡಿಮೆ, 2 = ಮಧ್ಯಮ, 3+ = ಹೆಚ್ಚಿನ ಆದ್ಯತೆ).",
    allWards: "ಎಲ್ಲಾ ವಾರ್ಡ್‌ಗಳು",
    noNearbyTitle: "ಹತ್ತಿರದಲ್ಲಿ ಇನ್ನೂ ದೂರುಗಳಿಲ್ಲ",
    noNearbyDesc:
      "ಈ ವಾರ್ಡ್‌ನಲ್ಲಿ ದಾಖಲಾದ ದೂರುಗಳು ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ ಮತ್ತು ನಾಗರಿಕರು ಮತ ನೀಡಬಹುದು.",
    citizenSupportSingular: "ನಾಗರಿಕ ಬೆಂಬಲ",
    citizenSupportPlural: "ನಾಗರಿಕ ಬೆಂಬಲಗಳು",
    supportIssue: "ಬೆಂಬಲ ನೀಡಿ",
    votedCooldown: "ಮತ ನೀಡಲಾಗಿದೆ (7 ದಿನ ನಿರ್ಬಂಧ)",
    resolvedClosed: "ಬಗೆಹರಿದಿದೆ",
    submittingVote: "ಮತ ಸಲ್ಲಿಸಲಾಗುತ್ತಿದೆ...",

    // Performance Ratings
    performanceRatingsEyebrow: "ಪಾರದರ್ಶಕ ಹೊಣೆಗಾರಿಕೆ",
    wardContractorRatingsTitle: "ವಾರ್ಡ್ ಮತ್ತು ಗುತ್ತಿಗೆದಾರ ಕಾರ್ಯಕ್ಷಮತೆ ರೇಟಿಂಗ್",
    wardContractorRatingsDesc:
      "ಪರಿಶೀಲಿತ ದುರಸ್ತಿಗಳು, SLA ಗಡುವು ಮತ್ತು ನಾಗರಿಕ ಪ್ರತಿಕ್ರಿಯೆಯಿಂದ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಲೆಕ್ಕಹಾಕಲಾಗಿದೆ. 3 ಪೂರ್ಣಗೊಂಡ ದೂರುಗಳಿಗಿಂತ ಕಡಿಮೆಯಿದ್ದರೆ 'ಅಪೂರ್ಣ ಮಾಹಿತಿ' ತೋರಿಸುತ್ತದೆ.",
    insufficientData: "ಅಪೂರ್ಣ ಮಾಹಿತಿ",
    wardRating: "ವಾರ್ಡ್ ರೇಟಿಂಗ್",
    contractorRating: "ಗುತ್ತಿಗೆದಾರ ರೇಟಿಂಗ್",
    verifiedMetric: "ಪರಿಶೀಲಿತ",
    avgTimeMetric: "ಸರಾಸರಿ ಸಮಯ",
    onTimeMetric: "ಸಮಯಕ್ಕೆ ಸರಿಯಾಗಿ",
    satisfactionMetric: "ತೃಪ್ತಿ",
    overdueLabel: "ವಿಳಂಬವಾಗಿದೆ",
    disputedLabel: "ಆಕ್ಷೇಪಿತ",
    noCompletedRepairsYet: "ಇನ್ನೂ ಪೂರ್ಣಗೊಂಡ ದುರಸ್ತಿಗಳಿಲ್ಲ —",
    verifiedCompletionsUnit: "ಪರಿಶೀಲಿತ ದುರಸ್ತಿಗಳ ನಂತರ ರೇಟಿಂಗ್ ಪ್ರಕಟವಾಗುತ್ತದೆ.",

    // Citizen Report Page
    reportEyebrow: "ನಾಗರಿಕ ಸೇವಾ ಪೋರ್ಟಲ್",
    reportTitle: "ನಾಗರಿಕ ದೂರು ದಾಖಲಿಸಿ",
    reportDesc:
      "ವಾರ್ಡ್ ಅಧಿಕಾರಿ ಕ್ರಮಕ್ಕಾಗಿ ಪರಿಶೀಲಿತ GPS ಸ್ಥಳದೊಂದಿಗೆ ನೇರ ಕ್ಯಾಮೆರಾ ಫೋಟೋ ಸಲ್ಲಿಸಿ.",
    stepPrivacy: "ಗೌಪ್ಯತೆ ಮತ್ತು ಮಾರ್ಗಸೂಚಿ",
    stepCameraDetails: "ನೇರ ಫೋಟೋ ಮತ್ತು ವಿವರಗಳು",
    howVerificationWorks: "ಸಾಕ್ಷ್ಯ ಪರಿಶೀಲನೆ ಹೇಗೆ ಕಾರ್ಯನಿರ್ವಹಿಸುತ್ತದೆ",
    consentAcceptText:
      "ಈ ಫೋಟೋ ಮತ್ತು GPS ಪರಿಶೀಲನಾ ಮಾಹಿತಿಯನ್ನು ಹೇಗೆ ಬಳಸಲಾಗುತ್ತದೆ ಎಂಬುದನ್ನು ನಾನು ಅರ್ಥಮಾಡಿಕೊಂಡಿದ್ದೇನೆ ಮತ್ತು ನೇರ ಕ್ಯಾಮೆರಾ ಸೆರೆಹಿಡಿಯಲು ಮುಂದುವರಿಯಲು ಬಯಸುತ್ತೇನೆ.",
    continueToCamera: "ಕ್ಯಾಮೆರಾಕ್ಕೆ ಮುಂದುವರಿಯಿರಿ",
    shortTitleLabel: "ಸಂಕ್ಷಿಪ್ತ ಶೀರ್ಷಿಕೆ",
    shortTitlePlaceholder: "ಉದಾ. ಬಸ್ ನಿಲ್ದಾಣದ ಹೊರಗೆ ದೊಡ್ಡ ರಸ್ತೆ ಗುಂಡಿ",
    descLabel: "ವಿವರಣೆ ಮತ್ತು ಗುರುತು ಸ್ಥಳ",
    descPlaceholder: "ಸಮಸ್ಯೆ ಮತ್ತು ಹತ್ತಿರದ ರಸ್ತೆ/ಕಟ್ಟಡದ ಗುರುತನ್ನು ವಿವರಿಸಿ...",
    categoryLabel: "ಸಮಸ್ಯೆ ವರ್ಗ (ಸಲ್ಲಿಸಿದಾಗ AI ಫೋಟೋವನ್ನು ಸ್ವಯಂ ಗುರುತಿಸುತ್ತದೆ)",
    wardLabel: "ಪುರಸಭೆ ವಾರ್ಡ್ (GPS ನಿಂದ ಸ್ವಯಂ ಗುರುತಿಸಲಾಗುತ್ತದೆ)",
    autoDetectWardOpt: "GPS ನಿರ್ದೇಶಾಂಕಗಳಿಂದ ವಾರ್ಡ್ ಸ್ವಯಂ ಗುರುತಿಸಿ",
    liveCameraEvidence: "ನೇರ ಕ್ಯಾಮೆರಾ ಸಾಕ್ಷ್ಯ",
    retakePhoto: "ಮತ್ತೆ ಫೋಟೋ ತೆಗೆಯಿರಿ",
    openLiveCamera: "ನೇರ ಕ್ಯಾಮೆರಾ ತೆರೆಯಿರಿ",
    capturePhoto: "ಜಿಯೋ-ಟ್ಯಾಗ್ ಫೋಟೋ ಸೆರೆಹಿಡಿಯಿರಿ",
    submitComplaint: "ದೂರು ಸಲ್ಲಿಸಿ",
    submittingComplaint: "ದೂರು ಸಲ್ಲಿಸಲಾಗುತ್ತಿದೆ...",
    complaintSubmitted: "ದೂರು ಸಲ್ಲಿಸಲಾಗಿದೆ",
    trackProgress: "ದೂರು ಪ್ರಗತಿ ನೋಡಿ",
    submitAnother: "ಮತ್ತೊಂದು ದೂರು ದಾಖಲಿಸಿ",

    // Kannada Voice Input / Output
    voiceCardEyebrow: "ಕನ್ನಡ ಧ್ವನಿ ದೂರು ಸೌಲಭ್ಯ",
    voiceCardTitle: "ಕನ್ನಡದಲ್ಲಿ ಮಾತನಾಡಿ ದೂರು ದಾಖಲಿಸಿ",
    voiceCardDesc:
      "ಕನ್ನಡದಲ್ಲಿ (ಅಥವಾ ಕನ್ನಡ-ಇಂಗ್ಲಿಷ್ ಮಿಶ್ರಣದಲ್ಲಿ) ಸಹಜವಾಗಿ ಮಾತನಾಡಿ. ವ್ಯವಸ್ಥೆಯು ನಿಮ್ಮ ಮಾತನ್ನು ರಚನಾತ್ಮಕ ದೂರಾಗಿ ಪರಿವರ್ತಿಸಿ, ಇಲಾಖೆಯನ್ನು ಗುರುತಿಸಿ ಮತ್ತು ಧ್ವನಿಯಲ್ಲಿ ಓದಿ ಹೇಳುತ್ತದೆ.",
    startKannadaVoice: "ಕನ್ನಡದಲ್ಲಿ ಮಾತನಾಡಿ",
    stopListening: "ಆಲಿಸುವುದು ನಿಲ್ಲಿಸಿ",
    listeningSpeakNow: "ಕನ್ನಡ (kn-IN) ಆಲಿಸಲಾಗುತ್ತಿದೆ... ಈಗ ಮಾತನಾಡಿ",
    recordVoiceFallback: "ಧ್ವನಿ ರೆಕಾರ್ಡ್ ಮಾಡಿ",
    stopAudioRecording: "ರೆಕಾರ್ಡಿಂಗ್ ನಿಲ್ಲಿಸಿ",
    voiceTranscriptLabel: "ಧ್ವನಿ ಲಿಪ್ಯಂತರ / ಕನ್ನಡ ಪಠ್ಯ",
    voiceTranscriptPlaceholder:
      "ಮೈಕ್‌ನಲ್ಲಿ ಮಾತನಾಡಿ ಅಥವಾ ಇಲ್ಲಿ ಕನ್ನಡ ದೂರನ್ನು ನಮೂದಿಸಿ, ಉದಾ. ಇಂದಿರಾನಗರ ಬಸ್ ನಿಲ್ದಾಣದ ಹತ್ತಿರ ರಸ್ತೆಯಲ್ಲಿ ದೊಡ್ಡ ಗುಂಡಿ ಇದೆ",
    convertToStructured: "ರಚನಾತ್ಮಕ ದೂರಾಗಿ ಪರಿವರ್ತಿಸಿ",
    convertingVoice: "ಪರಿವರ್ತಿಸಲಾಗುತ್ತಿದೆ...",
    sampleKannadaLabel: "ತ್ವರಿತ ಕನ್ನಡ ಧ್ವನಿ ಉದಾಹರಣೆಗಳು:",
    structuredPreviewTitle: "ರಚನಾತ್ಮಕ ದೂರು ಸಿದ್ಧವಾಗಿದೆ",
    detectedCategory: "ಗುರುತಿಸಿದ ವರ್ಗ",
    suggestedDepartment: "ಸೂಚಿಸಿದ ಇಲಾಖೆ",
    extractedLandmark: "ಗುರುತು ಸ್ಥಳ",
    applyToForm: "ಫಾರ್ಮ್‌ಗೆ ಅನ್ವಯಿಸಲಾಗಿದೆ",
    listenInKannada: "ಕನ್ನಡದಲ್ಲಿ ಕೇಳಿ",
    readAloudLabel: "ಕೇಳಿ",
    stopSpeaking: "ಧ್ವನಿ ನಿಲ್ಲಿಸಿ",
    voicePlaybackDone: "ಧ್ವನಿ ಓದುವಿಕೆ ಸಕ್ರಿಯವಾಗಿದೆ",
    speechUnsupportedNote:
      "ನೇರ ಧ್ವನಿ ಗುರುತಿಸುವಿಕೆ ಬ್ರೌಸರ್ ಮೈಕ್ರೊಫೋನ್ ಬಳಸುತ್ತದೆ; ನೀವು ಆಡಿಯೋ ರೆಕಾರ್ಡ್ ಮಾಡಬಹುದು ಅಥವಾ ನೇರವಾಗಿ ಕನ್ನಡದಲ್ಲಿ ಟೈಪ್ ಮಾಡಿ ಪರಿವರ್ತಿಸಬಹುದು.",

    // Citizen Complaint Detail
    backToMyComplaints: "ನನ್ನ ದೂರುಗಳಿಗೆ ಹಿಂತಿರುಗಿ",
    citizenCaseTracker: "ನಾಗರಿಕ ದೂರು ಟ್ರ್ಯಾಕರ್",
    reportedDescription: "ವರದಿಯಾದ ವಿವರಣೆ",
    evidencePhotosVerification: "ಸಾಕ್ಷ್ಯ ಫೋಟೋಗಳು ಮತ್ತು ಪರಿಶೀಲನೆ",
    verificationProgress: "ಪರಿಶೀಲನಾ ಪ್ರಗತಿ",
    confirmRepairTitle: "ಪೂರ್ಣಗೊಂಡ ದುರಸ್ತಿಯನ್ನು ದೃಢೀಕರಿಸಿ",
    qualityRatingLabel: "ದುರಸ್ತಿ ಗುಣಮಟ್ಟ ರೇಟಿಂಗ್ (1-5 ನಕ್ಷತ್ರಗಳು)",
    submitFeedback: "ಪ್ರತಿಕ್ರಿಯೆ ಸಲ್ಲಿಸಿ",

    // Officer Portal
    officerHeroPill: "ವಾರ್ಡ್ ಅಧಿಕಾರಿ ಪರಿಶೀಲನಾ ಕಚೇರಿ",
    officerHeroTitle: "ವಾರ್ಡ್ ನಿಯೋಜನೆ ಮತ್ತು ಪರಿಶೀಲನೆ",
    officerHeroDesc:
      "AI ನಿಯೋಜಿಸಿದ ಇಲಾಖೆ ಅಥವಾ ವಾರ್ಡ್ ಪ್ರಕಾರ ಫಿಲ್ಟರ್ ಮಾಡಿ, SLA ಗಡುವಿನೊಂದಿಗೆ ಗುತ್ತಿಗೆದಾರರನ್ನು ನಿಯೋಜಿಸಿ ಮತ್ತು ವರ್ಗೀಕರಣಗಳನ್ನು ತಿದ್ದುಪಡಿ ಮಾಡಿ.",
    allDepartments: "ಎಲ್ಲಾ ಇಲಾಖೆಗಳು",
    allVisibleWards: "ಎಲ್ಲಾ ವಾರ್ಡ್‌ಗಳು",
    assignWork: "ಕೆಲಸ ನಿಯೋಜಿಸಿ",
    reviewCase: "ಪ್ರಕರಣ ಪರಿಶೀಲಿಸಿ",
    wardPerformanceTitle: "ವಾರ್ಡ್ ಕಾರ್ಯಕ್ಷಮತೆ ರೇಟಿಂಗ್",
    manualReviewTab: "ಮಾನವ ಪರಿಶೀಲನೆ",
    disputesTab: "ಆಕ್ಷೇಪಣೆಗಳು",
    overdueTab: "ವಿಳಂಬಿತ",

    // Contractor Portal
    contractorHeroPill: "ಗುತ್ತಿಗೆದಾರ ಕ್ಷೇತ್ರ ಕಾರ್ಯಾಚರಣೆ",
    contractorHeroTitle: "ನಿಯೋಜಿತ ಕೆಲಸದ ಆದೇಶಗಳು",
    contractorHeroDesc:
      "ಕೆಲಸದ ಆದ್ಯತೆ ಮತ್ತು SLA ಗಡುವು ಗಮನಿಸಿ, ದುರಸ್ತಿಯ ಮೊದಲು ಮತ್ತು ನಂತರದ GPS ಫೋಟೋ ಸಾಕ್ಷ್ಯ ಸಲ್ಲಿಸಿ.",
    syncJobs: "ಕೆಲಸ ನವೀಕರಿಸಿ",
    myContractorPerformanceTitle: "ನನ್ನ ಗುತ್ತಿಗೆದಾರ ಕಾರ್ಯಕ್ಷಮತೆ ರೇಟಿಂಗ್",
    pendingCapture: "ಫೋಟೋ ಬಾಕಿ ಇದೆ",
    reworkRequired: "ಮರುದುರಸ್ತಿ ಅಗತ್ಯ",
    awaitingClosure: "ಮುಕ್ತಾಯಕ್ಕೆ ಕಾಯುತ್ತಿದೆ",
    openWorkOrder: "ಕೆಲಸದ ಆದೇಶ ತೆರೆಯಿರಿ",

    // Admin Portal
    adminHeroPill: "ನಿರ್ಬಂಧಿತ ಆಡಳಿತ",
    adminHeroTitle: "ಆಡಳಿತ ಮತ್ತು ಪಾತ್ರ ನಿಯಂತ್ರಣ",
    adminHeroDesc:
      "ವಾರ್ಡ್ ಜಿಯೋ-ಗಡಿಗಳು, ಅಧಿಕಾರಿ/ಗುತ್ತಿಗೆದಾರ ಪಾತ್ರಗಳನ್ನು ನಿರ್ವಹಿಸಿ ಮತ್ತು ವಾರ್ಡ್ ಹೊಣೆಗಾರಿಕೆ ಪರಿಶೀಲಿಸಿ.",
    municipalWardsTitle: "ಪುರಸಭೆ ವಾರ್ಡ್‌ಗಳು",

    // Profile
    accountProfileTitle: "ಖಾತೆ ಪ್ರೊಫೈಲ್",
    accountProfileDesc:
      "ನಿಮ್ಮ ಪರಿಶೀಲಿತ ನಗರಪ್ರಮಾಣ್ ಗುರುತು, ಪಾತ್ರ ಅನುಮತಿಗಳು ಮತ್ತು ಪೋರ್ಟಲ್ ಸೆಟ್ಟಿಂಗ್‌ಗಳು.",
    saveProfile: "ಬದಲಾವಣೆಗಳನ್ನು ಉಳಿಸಿ",

    // Nearby Citizen Verification
    nearbyAlertsTitle: "ಹತ್ತಿರದ ದುರಸ್ತಿ ಪರಿಶೀಲನಾ ಸೂಚನೆಗಳು",
    nearbyAlertsDesc:
      "ನಿಮ್ಮ ಹತ್ತಿರ ಪೂರ್ಣಗೊಂಡ ದುರಸ್ತಿಗಳಿಗೆ ಸ್ಥಳೀಯ ನಾಗರಿಕರಿಂದ ಸ್ವತಂತ್ರ ದೃಢೀಕರಣ ಅಥವಾ ಆಕ್ಷೇಪಣೆ ಅಗತ್ಯವಿದೆ.",
    markAllRead: "ಎಲ್ಲವನ್ನು ಓದಿದಂತೆ ಗುರುತಿಸಿ",
    verifyRepairAction: "ದುರಸ್ತಿ ಪರಿಶೀಲಿಸಿ",
    verifiedAlreadyBadge: "ಪರಿಶೀಲಿಸಲಾಗಿದೆ",
    nearbyConsensusLabel: "ಸಮುದಾಯ ಪರಿಶೀಲನೆ",
    independentVerifyTitle: "ಸ್ವತಂತ್ರ ಹತ್ತಿರದ ನಾಗರಿಕ ಪರಿಶೀಲನೆ",
    independentVerifyDesc:
      "ಮೂಲ ದೂರು, ಮೊದಲು (BEFORE) ಮತ್ತು ನಂತರ (AFTER) ದುರಸ್ತಿ ಫೋಟೋಗಳನ್ನು ಪರಿಶೀಲಿಸಿ. ನಿಮ್ಮ ಸ್ವತಂತ್ರ ಪ್ರತಿಕ್ರಿಯೆ ದುರಸ್ತಿಯ ಗುಣಮಟ್ಟವನ್ನು ಖಚಿತಪಡಿಸಲು ಸಹಾಯ ಮಾಡುತ್ತದೆ.",
    fixedBtn: "ಸರಿಯಾಗಿದೆ",
    partialBtn: "ಭಾಗಶಃ ಸರಿಯಾಗಿದೆ",
    notFixedBtn: "ಸರಿಯಾಗಿಲ್ಲ",
    submitVerification: "ಸ್ವತಂತ್ರ ಪರಿಶೀಲನೆ ಸಲ್ಲಿಸಿ",
  },
} as const;

export type TranslationKey = keyof typeof TRANSLATIONS.en;

export const ROLE_LABELS_I18N: Record<AppLanguage, Record<Role, string>> = {
  en: {
    CITIZEN: "Citizen",
    CONTRACTOR: "Contractor",
    OFFICER: "Ward Officer",
    ADMIN: "Admin",
  },
  kn: {
    CITIZEN: "ನಾಗರಿಕ",
    CONTRACTOR: "ಗುತ್ತಿಗೆದಾರ",
    OFFICER: "ವಾರ್ಡ್ ಅಧಿಕಾರಿ",
    ADMIN: "ನಿರ್ವಾಹಕ",
  },
};

export const PORTAL_NAMES_I18N: Record<AppLanguage, Record<Role, string>> = {
  en: {
    CITIZEN: "Citizen Service Portal",
    CONTRACTOR: "Contractor Field Portal",
    OFFICER: "Ward Officer Inspection Desk",
    ADMIN: "System Governance Console",
  },
  kn: {
    CITIZEN: "ನಾಗರಿಕ ಸೇವಾ ಪೋರ್ಟಲ್",
    CONTRACTOR: "ಗುತ್ತಿಗೆದಾರ ಕ್ಷೇತ್ರ ಪೋರ್ಟಲ್",
    OFFICER: "ವಾರ್ಡ್ ಅಧಿಕಾರಿ ಪರಿಶೀಲನಾ ಕಚೇರಿ",
    ADMIN: "ವ್ಯವಸ್ಥೆ ಆಡಳಿತ ಕನ್ಸೋಲ್",
  },
};

export const CATEGORY_LABELS_I18N: Record<
  AppLanguage,
  Record<ComplaintCategory | "AUTO" | "UNCERTAIN", string>
> = {
  en: {
    AUTO: "AI Auto-Detect",
    ROAD: "Road",
    DRAINAGE: "Drainage",
    FOOTPATH: "Footpath",
    STREETLIGHT: "Streetlight",
    UNCERTAIN: "Uncertain",
  },
  kn: {
    AUTO: "AI ಸ್ವಯಂ ಗುರುತಿಸುವಿಕೆ",
    ROAD: "ರಸ್ತೆ",
    DRAINAGE: "ಚರಂಡಿ",
    FOOTPATH: "ಪಾದಚಾರಿ ಮಾರ್ಗ",
    STREETLIGHT: "ಬೀದಿ ದೀಪ",
    UNCERTAIN: "ಅಸ್ಪಷ್ಟ",
  },
};

export function getCategoryDisplayLabel(cat: string, lang: AppLanguage): string {
  const upper = cat.trim().toUpperCase();
  return (CATEGORY_LABELS_I18N[lang] as Record<string, string | undefined>)[upper] ?? cat;
}

export const DEPARTMENT_LABELS_I18N: Record<AppLanguage, Record<Department, string>> = {
  en: {
    PWD: "PWD (Public Works Dept.)",
    BWSSB: "BWSSB (Water & Sewerage)",
    ELECTRICAL: "Electrical Department",
    MUNICIPAL: "Local Municipal Body",
    MANUAL_REVIEW: "Manual Officer Review",
  },
  kn: {
    PWD: "ಲೋಕೋಪಯೋಗಿ ಇಲಾಖೆ (PWD)",
    BWSSB: "ಜಲಮಂಡಳಿ (BWSSB)",
    ELECTRICAL: "ವಿದ್ಯುತ್ ಇಲಾಖೆ",
    MUNICIPAL: "ಸ್ಥಳೀಯ ಪುರಸಭೆ",
    MANUAL_REVIEW: "ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆ",
  },
};

export const PRIORITY_LABELS_I18N: Record<AppLanguage, Record<ComplaintPriority, string>> = {
  en: {
    HIGH: "HIGH",
    MEDIUM: "MEDIUM",
    LOW: "LOW",
  },
  kn: {
    HIGH: "ಹೆಚ್ಚಿನ ಆದ್ಯತೆ",
    MEDIUM: "ಮಧ್ಯಮ ಆದ್ಯತೆ",
    LOW: "ಕಡಿಮೆ ಆದ್ಯತೆ",
  },
};

export const STATUS_LABELS_I18N: Record<AppLanguage, Record<ComplaintStatus, string>> = {
  en: {
    SUBMITTED: "Submitted",
    ASSIGNED: "Assigned",
    IN_PROGRESS: "Repair in progress",
    EVIDENCE_SUBMITTED: "Evidence submitted",
    AI_ASSESSED: "AI checked",
    AWAITING_CITIZEN: "Awaiting citizen",
    CITIZEN_ACCEPTS: "Citizen says fixed",
    CITIZEN_REJECTS: "Citizen disputes",
    OFFICER_REVIEW: "Officer review",
    DISPUTE_REVIEW: "Dispute under review",
    FURTHER_REPAIR_REQUIRED: "Further repair required",
    REASSIGNED: "Sent back for repair",
    VERIFIED_COMPLETE: "Verified complete",
  },
  kn: {
    SUBMITTED: "ಸಲ್ಲಿಸಲಾಗಿದೆ",
    ASSIGNED: "ನಿಯೋಜಿಸಲಾಗಿದೆ",
    IN_PROGRESS: "ದುರಸ್ತಿ ಪ್ರಗತಿಯಲ್ಲಿದೆ",
    EVIDENCE_SUBMITTED: "ಸಾಕ್ಷ್ಯ ಸಲ್ಲಿಸಲಾಗಿದೆ",
    AI_ASSESSED: "AI ಪರಿಶೀಲನೆ",
    AWAITING_CITIZEN: "ನಾಗರಿಕ ಪ್ರತಿಕ್ರಿಯೆಗಾಗಿ ಕಾಯುತ್ತಿದೆ",
    CITIZEN_ACCEPTS: "ನಾಗರಿಕ ದೃಢೀಕರಿಸಿದ್ದಾರೆ",
    CITIZEN_REJECTS: "ನಾಗರಿಕ ಆಕ್ಷೇಪಣೆ",
    OFFICER_REVIEW: "ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆ",
    DISPUTE_REVIEW: "ಆಕ್ಷೇಪಣೆ ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ",
    FURTHER_REPAIR_REQUIRED: "ಹೆಚ್ಚುವರಿ ದುರಸ್ತಿ ಅಗತ್ಯ",
    REASSIGNED: "ದುರಸ್ತಿಗೆ ಮರಳಿಸಲಾಗಿದೆ",
    VERIFIED_COMPLETE: "ಪರಿಶೀಲಿತ ಪೂರ್ಣ",
  },
};

export function getNavLabel(
  href: string,
  fallback: string,
  lang: AppLanguage,
): string {
  const dict = TRANSLATIONS[lang];
  switch (href) {
    case "/citizen/dashboard":
      return dict.navCitizenComplaints;
    case "/citizen/report":
      return dict.navCitizenReport;
    case "/contractor/dashboard":
      return dict.navContractorJobs;
    case "/officer/dashboard":
      return dict.navOfficerQueue;
    case "/dashboard":
      return dict.navAccountability;
    case "/admin":
      return dict.navAdminPanel;
    case "/profile":
      return dict.navProfile;
    default:
      return fallback;
  }
}
