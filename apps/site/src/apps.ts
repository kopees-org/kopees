/** The template apps on the landing page: stage colors, and the still screens around the playable phone. */
export interface StageApp {
  key: string;
  name: string;
  kind: string;
  /** Stage background and the text on it. */
  color: string;
  ink: string;
  /** Screen ids, from far left to far right. The playable phone stands in the middle. */
  around: [string, string, string, string];
}

export const STAGE_APPS: StageApp[] = [
  { key: 'nutrition', name: 'Mealmoss', kind: 'Food diary', color: '#ffc83a', ink: '#1d1400', around: ['height', 'snap', 'weight', 'ready'] },
  { key: 'dating', name: 'Sparkmoor', kind: 'Dating', color: '#ff4f9a', ink: '#24081a', around: ['likes', 'lines', 'safety', 'ready'] },
  { key: 'language', name: 'Lingolark', kind: 'Languages', color: '#6cc3ff', ink: '#06243d', around: ['level', 'greetings', 'first_word', 'ready'] },
  { key: 'fitness', name: 'Liftlane', kind: 'Workouts', color: '#d6ff3d', ink: '#0b0c0a', around: ['days', 'moves', 'weight', 'ready'] },
  { key: 'sleep', name: 'Lullmere', kind: 'Sleep', color: '#3a34a8', ink: '#ffffff', around: ['hours', 'sounds', 'breathe', 'ready'] },
  { key: 'recipes', name: 'Spoonfable', kind: 'Recipes', color: '#e8462f', ink: '#1f0502', around: ['people', 'dishes', 'time', 'ready'] },
  { key: 'finance', name: 'Pennyfold', kind: 'Saving', color: '#7fdcb0', ink: '#04251a', around: ['goal', 'amount', 'leaks', 'ready'] },
  { key: 'journal', name: 'Pagefern', kind: 'Journal', color: '#b89bf5', ink: '#1d0f38', around: ['mood', 'first_line', 'prompts', 'ready'] },
  { key: 'habits', name: 'Steadfern', kind: 'Habits', color: '#e08a57', ink: '#2a1004', around: ['minutes', 'habits', 'moment', 'ready'] },
  { key: 'saas', name: 'Crewlane', kind: 'Team work', color: '#2f49f0', ink: '#ffffff', around: ['size', 'tour', 'people', 'ready'] },
  { key: 'smart_home', name: 'Lumenhall', kind: 'Smart home', color: '#e39a63', ink: '#2a1008', around: ['first', 'warmth', 'evening', 'ready'] },
  { key: 'music', name: 'Halcyra', kind: 'Music', color: '#3b1f8f', ink: '#ffffff', around: ['when', 'sounds', 'energy', 'ready'] },
  { key: 'hiking', name: 'Farlight', kind: 'Hiking', color: '#a8624f', ink: '#ffffff', around: ['walk', 'distance', 'places', 'ready'] },
  { key: 'reading', name: 'Marblepage', kind: 'Classic books', color: '#1e3a31', ink: '#f5ebd6', around: ['draws', 'time', 'evening', 'ready'] },
  { key: 'skincare', name: 'Dewlily', kind: 'Skincare', color: '#cf9ec4', ink: '#331a37', around: ['feel', 'time', 'when', 'ready'] },
  { key: 'news', name: 'Tenfold', kind: 'Daily news', color: '#ff4a26', ink: '#111111', around: ['topics', 'promise', 'depth', 'ready'] },
];
