export const REPLY_EXAMPLES = {
  missed_call: { starter: "I hear you. I should have let you know I couldn’t call. When would be a good time to talk?", label: "Missed a call", message: "I waited for your call last night. Were you busy?" },
  reschedule: { starter: "I was looking forward to tonight too. Can we pick another time together?", label: "Reschedule a date", message: "I'm disappointed we have to cancel tonight. Can we pick another day?" },
  reconnect: { starter: "Take your time. I care about you, and I’m ready to listen when you feel up to talking.", label: "Reconnect after an argument", message: "Yesterday felt tense. I want to talk, but I need a little time first." },
} as const;

export const COACH_IDEAS = {
  distance: { starter: "Take a ten-minute walk at the same time and call each other. Each of you gets to describe one thing the other person would enjoy seeing.", label: "Feel closer from afar", message: "Suggest one small way for a long-distance couple to spend time together tonight." },
  date: { starter: "Give each other three clues for a neighborhood scavenger hunt. End at a favorite spot and share a snack.", label: "Plan a low-cost date", message: "Suggest a playful date for two people with a small budget and an hour to spare." },
  appreciation: { starter: "Pick one small thing your partner did this week. Leave them a note saying exactly how it made your day easier.", label: "Show appreciation", message: "Suggest a thoughtful gesture to thank a partner for the little things they do." },
} as const;
