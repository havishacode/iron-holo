/* Phrases JARVIS knows out of the box. Edit this file, commit, redeploy, and
   they are there for everyone. People can also teach their own from the panel
   or by voice ("Jarvis, when I say movie time, say enjoy the show"); those are
   saved in each person's browser and win over the ones below.

   Each entry:
     triggers : what you say (any of them)
     reply    : what JARVIS says. A string, or a list to pick one at random.
                Placeholders: {time} {date} {model} {part}
     run      : optional. Normal commands to carry out, in order. Use
                "wait 2000" to pause for two seconds. */

export const DEFAULT_COMMANDS = [
  { triggers: ['who are you', 'what are you', 'introduce yourself'],
    reply: 'I am JARVIS, sir. A rather overqualified model viewer.' },
  { triggers: ['how are you', 'how are you doing', 'how are you today'],
    reply: ['Fully operational, sir.', 'All systems nominal, though I am told I lack a sense of smell.'] },
  { triggers: ['what time is it', "what's the time", 'what is the time', 'tell me the time'],
    reply: 'It is {time}, sir.' },
  { triggers: ["what's the date", 'what is the date', 'what day is it', "what's today's date"],
    reply: 'Today is {date}.' },
  { triggers: ['what am i looking at', 'what is on screen', "what's on screen"],
    reply: 'You are looking at the {model}.' },
  { triggers: ['tell me a joke', 'make me laugh', 'say something funny'],
    reply: [
      'I would tell you a joke about gravity, sir, but I would not want it to fall flat.',
      'Why did the engineer cross the road? To prove the bridge was load-bearing.',
      'I tried to write a joke about explosions, but it blew up in committee.',
    ] },
  { triggers: ['open the pod bay doors'],
    reply: 'I would, sir, but I believe that line belongs to another AI.' },
  { triggers: ['showtime', 'demo mode', 'show off', 'give me a demo'],
    reply: 'Showtime. Sit back, sir.',
    run: ['suit up', 'wait 3000', 'explode', 'wait 3200', 'rotate around', 'wait 2800', 'put it back together'] },
];
