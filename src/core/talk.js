// "Why the sky changes colour": an original practice talk, free to reuse (CC0).
export const TALK = {
  title: 'Why the sky changes colour',
  paragraphs: [
    { slide: 0, text: "Hello everyone. Today we are going to look at something you see every day and probably never question, which is the colour of the sky." },
    { slide: 0, text: "By the end you should be able to explain a blue noon, a red sunset, and the strange blue sunset you would see on Mars." },
    { slide: 1, text: "Start with sunlight. It looks white, but it is a mixture of colours, and each colour has its own wavelength." },
    { slide: 1, text: "Please write these two numbers down. Blue light is around 450 nanometres. Red light is around 700 nanometres." },
    { slide: 1, text: "Remember that blue is the shorter one, because everything else in this talk depends on it." },
    { slide: 2, text: "Now the air. Air is mostly nitrogen and oxygen, and those molecules are far smaller than a wavelength of light." },
    { slide: 2, text: "When light meets something that small, it scatters, and short wavelengths scatter much more strongly than long ones." },
    { slide: 2, text: "The rule was worked out by Lord Rayleigh. Halve the wavelength, and the scattering goes up sixteen times." },
    { slide: 2, text: "For our two numbers, that means blue scatters nearly six times more than red. Write that down too: six times." },
    { slide: 2, text: "So at noon, blue light bounces around the whole sky and reaches your eyes from every direction. That is why the sky looks blue." },
    { slide: 3, text: "At sunset, the light comes in low and has to cross far more air, up to about forty times more than at noon." },
    { slide: 3, text: "On that long trip nearly all the blue is scattered away before it reaches you. What is left is orange and red." },
    { slide: 3, text: "Clouds are different. Their water droplets are much bigger, so they scatter every colour about equally, and clouds look white." },
    { slide: 4, text: "Last stop, Mars. The air there is thin and full of fine dust, and by day the sky looks a dusty yellow brown." },
    { slide: 4, text: "Around the setting sun, that dust lets blue light through more directly, so the sunset has a blue glow. It is our sky, turned around." },
    { slide: 4, text: "So, three things to take home. Blue scatters more than red. More air means a redder sun. And dust can flip the whole story. Thank you." },
  ],
  slides: [
    { kind: 'title', title: 'Why the sky changes colour', note: 'Noon, sunset, and Mars' },
    { kind: 'waves', title: 'White light is a mixture', note: 'Which one is shorter?' },
    { kind: 'scatter', title: 'Small molecules, strong scattering', note: 'Rayleigh: half the wavelength, 16 times the scattering' },
    { kind: 'sunset', title: 'Low sun, long path', note: 'More air to cross' },
    { kind: 'mars', title: 'Mars turns it around', note: 'Fine dust, blue sunset' },
  ],
  questions: [
    { q: 'Roughly what wavelength did the speaker give for red light?', a: '700 nanometres' },
    { q: 'How many times more than red does blue scatter?', a: 'Nearly six times' },
    { q: 'Why do clouds look white?', a: 'Their droplets are bigger, so they scatter every colour about equally' },
  ],
};
