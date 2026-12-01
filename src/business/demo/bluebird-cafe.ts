import { Business } from '../types';

/**
 * A made-up café for demos and tests. The phone number is from the UK range
 * kept for fiction, and .example domains never resolve.
 * Some questions are left unanswered on purpose, to show the bot asking the owner.
 */
export const bluebirdCafe: Business = {
  id: 'bluebird-cafe',
  name: 'Bluebird Café',
  type: 'restaurant',
  timeZone: 'Europe/London',
  hours: {
    mon: [['07:30', '18:00']],
    tue: [['07:30', '18:00']],
    wed: [['07:30', '18:00']],
    thu: [['07:30', '18:00']],
    fri: [['07:30', '18:00']],
    sat: [['08:30', '17:00']],
    sun: [['09:00', '15:00']],
  },
  hoursNote: 'The kitchen stops cooking 30 minutes before closing.',
  closures: [
    { date: '2026-12-25', label: 'Christmas Day' },
    { date: '2026-12-26', label: 'Boxing Day' },
    { date: '2027-01-01', label: "New Year's Day" },
  ],
  offeringsLabel: 'menu',
  offerings: [
    { name: 'Espresso', price: '£2.40' },
    { name: 'Filter coffee', price: '£2.80', aliases: ['coffee', 'black coffee', 'drip coffee'] },
    { name: 'Americano', price: '£2.90' },
    { name: 'Flat white', price: '£3.30' },
    { name: 'Latte', price: '£3.40' },
    { name: 'Cappuccino', price: '£3.40' },
    { name: 'Chai latte', price: '£3.60', aliases: ['chai'] },
    { name: 'Hot chocolate', price: '£3.50' },
    { name: 'Iced latte', price: '£3.80', aliases: ['iced coffee'] },
    { name: 'Matcha latte', price: '£3.90', available: false, aliases: ['matcha'] },
    { name: 'Oat milk', price: '+£0.40', note: 'soy milk too', aliases: ['oat', 'plant milk', 'soy milk'] },
    { name: 'Croissant', price: '£2.60' },
    { name: 'Banana bread', price: '£3.20', note: 'vegan' },
    { name: 'Avocado toast', price: '£8.50' },
    { name: 'Full breakfast', price: '£11.50', aliases: ['full english', 'fry up'] },
    { name: 'Vegan breakfast', price: '£10.50' },
    { name: 'Soup of the day', price: '£6.50', aliases: ['soup'] },
  ],
  delivery: {
    available: true,
    areas: ['Islington', 'Camden', 'Highbury', "King's Cross"],
    fee: '£2.50',
    time: '30–45 minutes',
    minimum: '£12',
  },
  place: {
    address: '21 Upper Example Street, Islington, London N1',
    directions: 'Two doors down from the post office.',
    mapUrl: 'https://maps.example/bluebird-cafe',
  },
  contact: {
    phone: '020 7946 0321',
    email: 'hello@bluebird.example',
    instagram: '@bluebird.example',
  },
  answers: {
    services: "We're an independent café with specialty coffee, breakfast all day and fresh bakes from our own kitchen.",
    holidays:
      "We're closed on Christmas Day, Boxing Day and New Year's Day. On other bank holidays we keep our Sunday hours (9 am–3 pm).",
    payment_methods: "We take cards, Apple Pay and Google Pay. We're cash-free.",
    discounts: 'Bring your own cup and get 25p off. Our loyalty card gives you every 10th coffee free.',
    refunds: "If anything isn't right with your order, tell us and we'll remake it or refund it.",
    how_to_order: 'Order at the counter, or order ahead for collection on our website.',
    walk_in: 'No booking needed, just walk in. We only reserve tables for groups of 8 or more.',
    wait_time: 'Coffee takes about 3–5 minutes. Cooked breakfasts take around 15 minutes.',
    accessibility: 'Step-free entrance and an accessible toilet.',
    parking:
      'We have no parking of our own. Angel tube station is a 5-minute walk, and buses 4, 19 and 30 stop outside.',
    bulk_orders: 'Yes, we do coffee and pastry orders for offices. Order 48 hours ahead.',
    pets: 'Dogs are welcome! We have water bowls and dog treats.',
    gift_cards: 'Yes, gift cards from £10 at the counter.',
    dietary: 'Plenty: a vegan breakfast, vegan banana bread, and oat or soy milk in any drink.',
    allergens:
      "Allergens are listed on the menu and we have gluten-free bread. Please tell us about allergies when ordering. Our kitchen handles nuts, so we can't promise anything is nut-free.",
    table_booking: "We don't take table bookings for small groups. For 8 or more, message us and we'll reserve a table.",
    takeaway: 'Yes, everything on the menu is available to take away.',
    group_events: {
      text: 'We host private events for up to 25 people in the evenings.',
      handoff: true,
    },
    catering: 'Yes, office catering for 10–60 people. Order 48 hours ahead.',
    kids: "Yes! We have high chairs and a small kids' menu.",
    wifi: 'Yes, free Wi-Fi. Laptops are welcome on weekdays; at weekends we keep tables laptop-free.',
    alcohol: "No alcohol, sorry. We're a coffee shop.",
    outdoor: 'A few tables outside on the pavement, weather permitting.',
    // Left unanswered on purpose: halal, jobs, reviews, languages, experience.
  },
  custom: [
    {
      id: 'custom:beans',
      question: 'Where does your coffee come from?',
      label: '☕ Our beans',
      variants: ['do you roast your own beans', 'who roasts your coffee', 'what coffee beans do you use'],
      answer: "We don't roast ourselves. Our beans come from a small roaster in Hackney.",
    },
  ],
  quickReplies: ['open_now', 'menu', 'location', 'delivery'],
  templates: {
    greeting: "Hi! 👋 Welcome to Bluebird Café. Ask me anything, or tap a question below.",
  },
};
