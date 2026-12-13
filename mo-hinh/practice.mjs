import {read,save} from "./lab.mjs";
export function record(id,percent) {
  const progress=read("progress",{});
  progress[id]=Math.max(progress[id]||0,Math.round(percent));
  save("progress",progress);
}
// Choices and explanations are authored locally. Never send or store the selected answer.
export function ask(container,question,done) {
  const prompt=document.createElement("p");
  prompt.className="prompt";
  prompt.textContent=question.text;
  const choices=document.createElement("div");
  choices.className="choices";
  const feedback=document.createElement("p");
  feedback.className="response";
  feedback.setAttribute("role","status");
  container.append(prompt,choices,feedback);
  question.answers.forEach(([answer,why],i)=>{
    const b=document.createElement("button");
    const letter=document.createElement("b");
    letter.textContent=String.fromCharCode(65+i);
    b.append(letter,answer);
    b.onclick=()=>{
      const correct=i===question.correct;
      b.dataset.grade=correct?"correct":"retry";
      feedback.textContent=why;
      feedback.className="response "+(correct?"good":"retry");
      if(correct){
        for(const key of choices.children)key.disabled=true;
        done();
      }
    };
    choices.append(b);
  });
}
