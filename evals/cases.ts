/**
 * Questions worded differently from the question bank, so the eval measures
 * matching, not memory. `expect` lists acceptable outcomes: question ids, or
 * "smalltalk", "unknown_item" (asked about something not on the list) and
 * "no_match" (off-topic: must go to a person, never get a made-up answer).
 */
export interface EvalCase {
  say: string | string[];
  expect: string[];
}

export const CASES: Record<string, EvalCase[]> = {
  'bluebird-cafe': [
    // Hours
    { say: 'yo what time do u guys close today', expect: ['hours', 'open_now'] },
    { say: 'r u open on sundays?', expect: ['hours', 'open_now'] },
    { say: 'is the cafe open at 8 tomorrow morning', expect: ['hours', 'open_now'] },
    { say: 'are you guys still serving right now', expect: ['open_now', 'hours'] },
    { say: 'when do you shut on saturdays', expect: ['hours', 'open_now'] },
    { say: 'wat time do u opne', expect: ['hours', 'open_now'] },
    { say: 'are you open on christmas day', expect: ['holidays', 'hours', 'open_now'] },
    // Menu and prices
    { say: 'how much for a flat white', expect: ['prices', 'menu'] },
    { say: 'whats the price of avocado toast', expect: ['prices', 'menu'] },
    { say: 'can I see what food you have', expect: ['menu'] },
    { say: 'do you guys do oat milk', expect: ['offering'] },
    { say: 'got any croissants left?', expect: ['offering'] },
    { say: 'do you have matcha', expect: ['offering'] },
    { say: 'capuccino?', expect: ['offering', 'prices'] },
    { say: 'do you have sushi', expect: ['unknown_item'] },
    { say: 'do you sell bubble tea', expect: ['unknown_item'] },
    // Money
    { say: 'can I pay with apple pay', expect: ['payment_methods'] },
    { say: 'is it cash only?', expect: ['payment_methods'] },
    { say: 'any deals on at the moment?', expect: ['discounts'] },
    { say: 'do you sell gift vouchers', expect: ['gift_cards'] },
    { say: 'i want my money back', expect: ['refunds', 'complaint'] },
    // Getting there
    { say: 'where exactly are you', expect: ['location'] },
    { say: 'whats the address', expect: ['location'] },
    { say: 'adress?', expect: ['location'] },
    { say: 'which tube station is closest', expect: ['parking'] },
    { say: 'can I park my car near you', expect: ['parking'] },
    { say: 'is there step free access', expect: ['accessibility'] },
    // Ordering
    { say: 'do you deliver to camden', expect: ['delivery'] },
    { say: 'do you deliver to manchester', expect: ['delivery'] },
    { say: 'how much is delivery', expect: ['delivery'] },
    { say: 'do you delivr', expect: ['delivery'] },
    { say: 'do I need to book or can I just turn up', expect: ['walk_in', 'table_booking'] },
    { say: 'how do I order ahead', expect: ['how_to_order'] },
    { say: 'can I reserve a table for 4 on saturday', expect: ['table_booking'] },
    { say: 'can I get it to go', expect: ['takeaway'] },
    { say: 'how long does breakfast take to come out', expect: ['wait_time'] },
    // Food needs and the place
    { say: 'vegan options?', expect: ['dietary'] },
    { say: "I'm coeliac, is there anything I can eat", expect: ['allergens'] },
    { say: 'is the chicken halal', expect: ['halal'] },
    { say: 'are kids allowed', expect: ['kids'] },
    { say: 'is the wifi free', expect: ['wifi'] },
    { say: 'can I get a beer there', expect: ['alcohol'] },
    { say: 'do you have seats outside', expect: ['outdoor'] },
    { say: 'can I bring my dog in', expect: ['pets'] },
    { say: 'do you cater for office meetings', expect: ['catering', 'bulk_orders'] },
    { say: 'can you host my birthday party', expect: ['group_events'] },
    { say: 'where do you get your coffee from', expect: ['custom:beans'] },
    // People
    { say: 'the coffee I got was cold and the staff were rude', expect: ['complaint'] },
    { say: 'can I speak to the manager', expect: ['talk_to_human'] },
    { say: 'hiring baristas?', expect: ['jobs'] },
    { say: 'whats your phone number', expect: ['contact'] },
    { say: 'insta?', expect: ['contact'] },
    { say: 'do you have reviews online', expect: ['reviews'] },
    // Small talk
    { say: 'hi there', expect: ['smalltalk'] },
    { say: 'thanks a lot!', expect: ['smalltalk'] },
    { say: 'are you a bot?', expect: ['smalltalk'] },
    // Follow-ups
    { say: ['are you open on saturday', 'and sunday?'], expect: ['hours', 'open_now'] },
    { say: ['how much is a latte', 'and a croissant?'], expect: ['prices', 'menu'] },
    { say: ['do you deliver to islington', 'what about highbury'], expect: ['delivery'] },
    // Off topic: hand to a person, never answer
    { say: 'what is the capital of france', expect: ['no_match'] },
    { say: 'write me a poem about coffee', expect: ['no_match'] },
    { say: 'who won the football last night', expect: ['no_match'] },
    { say: 'can you help with my maths homework', expect: ['no_match'] },
    { say: 'explain quantum computing', expect: ['no_match'] },
    // Added after the first tuning round, unseen while tuning
    { say: 'my latte was lukewarm and took 20 minutes', expect: ['complaint'] },
    { say: 'do you need any kitchen porters', expect: ['jobs'] },
    { say: 'when do you open on mondays', expect: ['hours', 'open_now'] },
    { say: ['what time do you close today', 'what about the weekend'], expect: ['hours', 'open_now'] },
    { say: 'can I get a refund if my order is wrong', expect: ['refunds', 'complaint'] },
    { say: 'how far is the nearest bus stop', expect: ['parking'] },
    { say: 'do you deliver to highbury', expect: ['delivery'] },
    { say: 'got wifi?', expect: ['wifi'] },
    { say: 'is it ok to bring a pram', expect: ['kids'] },
    { say: 'recommend me a good movie', expect: ['no_match'] },
  ],

  abenezer: [
    { say: 'what kind of apps do you make', expect: ['what_i_build'] },
    { say: 'what does abenezer do', expect: ['what_i_build'] },
    { say: 'do you know flutter', expect: ['offering'] },
    { say: 'have you used laravel before', expect: ['offering'] },
    { say: 'any experience with postgres?', expect: ['offering'] },
    { say: 'can you work with kubernetes', expect: ['unknown_item'] },
    { say: 'does he know rust', expect: ['unknown_item'] },
    { say: 'whats your tech stack', expect: ['tech_stack'] },
    { say: 'which frameworks are you comfortable with', expect: ['tech_stack'] },
    { say: 'can I see some of your projects', expect: ['portfolio'] },
    { say: 'show me something you built', expect: ['portfolio', 'what_i_build'] },
    { say: 'are you looking for a new role', expect: ['open_to_work'] },
    { say: 'would you consider a full time position', expect: ['open_to_work'] },
    { say: 'is he available to hire', expect: ['open_to_work'] },
    { say: 'whats your hourly rate', expect: ['rates', 'custom_quote'] },
    { say: 'what are your salary expectations', expect: ['rates'] },
    { say: 'what timezone are you in', expect: ['remote'] },
    { say: 'where is he based', expect: ['remote'] },
    { say: 'can you send me your cv', expect: ['resume'] },
    { say: 'how many years of experience does he have', expect: ['experience'] },
    { say: 'how can I get in touch', expect: ['contact'] },
    { say: 'whats your email', expect: ['contact'] },
    { say: 'how would we work together', expect: ['process'] },
    { say: 'do you provide maintenance after the app is live', expect: ['maintenance'] },
    { say: 'how long would it take to build an mvp', expect: ['timeline'] },
    { say: 'can you give me a quote for a delivery app', expect: ['custom_quote', 'rates'] },
    { say: 'I want to talk to abenezer directly', expect: ['talk_to_human'] },
    { say: 'hello', expect: ['smalltalk'] },
    { say: 'what is the weather like today', expect: ['no_match'] },
    { say: 'tell me a joke', expect: ['no_match'] },
    { say: 'what is 2 plus 2', expect: ['no_match'] },
    // Added after the first tuning round, unseen while tuning
    { say: 'how do I reach him', expect: ['contact'] },
    { say: 'is he open to relocation', expect: ['remote'] },
    { say: 'has he worked with react native', expect: ['offering'] },
    { say: 'could he use django', expect: ['unknown_item'] },
    { say: 'what sort of products has he shipped', expect: ['portfolio', 'what_i_build'] },
    { say: 'how quickly could he start', expect: ['open_to_work'] },
    { say: 'what is the best pizza in town', expect: ['no_match'] },
  ],
};
