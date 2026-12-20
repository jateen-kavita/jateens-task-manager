import type { ComponentProps } from 'react'
import type { MaterialCommunityIcons } from '@expo/vector-icons'

type Glyph = ComponentProps<typeof MaterialCommunityIcons>['name']

/** Words in a task title → a fitting icon and colour. First match wins, so specific words come first. */
const rules: [RegExp, Glyph, string][] = [
  [/\b(gym|workout|lift|weights?|exercise)\b/, 'dumbbell', '#E0663D'],
  [/\b(run|jog|walk|steps|hike|cycle|cycling|bike)\b/, 'run-fast', '#E0663D'],
  [/\b(yoga|stretch|meditat\w*|breathe)\b/, 'meditation', '#3FA88E'],
  [/\b(swim\w*)\b/, 'swim', '#2F8FD8'],
  [/\b(doctor|dentist|clinic|hospital|checkup|medicine|meds|pill)\b/, 'medical-bag', '#D84A5B'],
  [/\b(call|phone|ring)\b/, 'phone', '#2FA866'],
  [/\b(email|e-mail|mail|inbox|reply)\b/, 'email-outline', '#3B82D6'],
  [/\b(meet\w*|sync|standup|stand-up|interview|1:1)\b/, 'account-group', '#6C5CE7'],
  [/\b(present\w*|slides|deck|pitch)\b/, 'presentation', '#6C5CE7'],
  [/\b(code|coding|bug|deploy|build|app|api|program\w*|debug)\b/, 'laptop', '#4D5BD8'],
  [/\b(write|writing|essay|blog|draft|journal)\b/, 'pencil', '#8A63D2'],
  [/\b(read|reading|book|chapter)\b/, 'book-open-variant', '#C47A2C'],
  [/\b(study|exam|revise|revision|homework|assignment|lecture|class|course|learn\w*)\b/, 'school', '#C47A2C'],
  [/\b(shop\w*|buy|groceries|grocery|market|order)\b/, 'cart', '#E39B1B'],
  [/\b(cook\w*|dinner|lunch|breakfast|meal|recipe|bake)\b/, 'chef-hat', '#E3731B'],
  [/\b(clean\w*|laundry|wash|tidy|dishes|vacuum)\b/, 'broom', '#2BA3A3'],
  [/\b(pay|bill|bills|rent|bank|tax|taxes|invoice|budget|money)\b/, 'credit-card-outline', '#2E9E5B'],
  [/\b(travel|flight|trip|pack|packing|airport|train)\b/, 'airplane', '#2F8FD8'],
  [/\b(drive|car|fuel|petrol|service)\b/, 'car', '#5A6B7D'],
  [/\b(water|hydrate|drink)\b/, 'cup-water', '#2F8FD8'],
  [/\b(sleep|nap|bed|rest)\b/, 'bed', '#5B53C7'],
  [/\b(birthday|gift|party|celebrat\w*)\b/, 'gift-outline', '#D8457F'],
  [/\b(music|guitar|piano|practice|sing\w*)\b/, 'music-note', '#B04FD1'],
  [/\b(photo\w*|camera|edit)\b/, 'camera-outline', '#5A6B7D'],
  [/\b(plant\w*|garden\w*)\b/, 'sprout', '#3FA14F'],
  [/\b(dog|cat|pet|vet)\b/, 'paw', '#B5722E'],
  [/\b(plan|planning|review|organi[sz]e)\b/, 'clipboard-text-outline', '#5B53C7'],
]

export function taskIcon(title: string | undefined): { icon: Glyph; tint: string } | null {
  if (!title) return null
  const text = title.toLowerCase()
  for (const [pattern, icon, tint] of rules) if (pattern.test(text)) return { icon, tint }
  return null
}
