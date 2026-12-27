// "Sam comes round for tea": an original practice conversation, free to reuse (CC0).
// `you` lines are your side of it. `pause` is silence afterwards, in milliseconds.
export const CHAT = {
  title: 'Practice chat with Sam',
  who: 'Sam',
  paragraphs: [
    { text: "Hello! Sorry I'm late, the bus was full of people with shopping bags. How has your week been?", pause: 900 },
    { you: true, text: 'Not bad at all, thank you. Sit down and tell me yours.', pause: 900 },
    { text: 'Well, I have some news. I got the job at the library!', pause: 500 },
    { text: 'They asked about my favourite book. I told them about the one you used to read to me, with the lighthouse.', pause: 500 },
    { text: 'Do you still have it?', pause: 6500 },
    { text: 'No rush. Have a think about where it might be.', pause: 900 },
    { text: 'I was so nervous that I shook hands with the wrong person. He was there to mend the printer.', pause: 900 },
    { you: true, text: 'Oh dear. I bet he was very polite about it.', pause: 900 },
    { text: 'He was! I start on the second of March, and it is only ten minutes from here.', pause: 700 },
    { text: 'Oh, and Mum has a question about Sunday. She is making that soup you like.', pause: 400 },
    { text: 'Are you free for lunch at one?', pause: 6500 },
    { text: 'I can pick you up at half past twelve. Bring your warm coat, because it is going to be cold.', pause: 700 },
    { text: 'Right, I will put the kettle on. It is really good to see you.', pause: 600 },
  ],
};
