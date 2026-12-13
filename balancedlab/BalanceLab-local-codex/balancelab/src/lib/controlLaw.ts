const inputs = ['pitch','rate','integral','position','speed','time'] as const;
export type Inputs = Record<typeof inputs[number],number>;
type Expression = (state:Inputs)=>number;

function finite(value:number) {
  if (!Number.isFinite(value)) throw Error('Nonfinite result. Check the inputs and arithmetic.');
  return value;
}

// Each token creates at most one evaluation node. There are no calls or loops in the grammar.
export function compileLaw(source:string):Expression {
  if (source.length>512) throw Error('Limit the expression to 512 characters.');
  const tokens = source.match(/[A-Za-z_]+|(?:\d+\.?\d*|\.\d+)|\S/g) ?? [];
  if (tokens.length>96) throw Error('Use at most 96 numbers, inputs and operators.');
  let cursor = 0;

  function atom():Expression {
    const token = tokens[cursor++];
    if (!token) throw Error('Expected a number or input at the end.');
    if (token==='(') {
      const value = sum();
      if (tokens[cursor++]!==')') throw Error('Missing closing parenthesis.');
      return value;
    }
    if (token==='-') {
      const value = atom();
      return state=>-value(state);
    }
    if (/^[.\d]/.test(token) && token!=='.') {
      const value = finite(Number(token));
      return ()=>value;
    }
    const key = inputs.find(name=>name===token);
    if (!key) throw Error('Unknown input or symbol “'+token+'”.');
    return state=>finite(state[key]);
  }

  function product():Expression {
    let left = atom();
    while (tokens[cursor]==='*' || tokens[cursor]==='/') {
      const multiply = tokens[cursor++]==='*';
      const first = left;
      const second = atom();
      left = state=>{
        const a = first(state);
        const b = second(state);
        if (!multiply && b===0) throw Error('Division by zero.');
        return finite(multiply ? a*b : a/b);
      };
    }
    return left;
  }

  function sum():Expression {
    let left = product();
    while (tokens[cursor]==='+' || tokens[cursor]==='-') {
      const add = tokens[cursor++]==='+';
      const first = left;
      const second = product();
      left = state=>finite(add ? first(state)+second(state) : first(state)-second(state));
    }
    return left;
  }

  const evaluate = sum();
  if (cursor!==tokens.length) throw Error('Expected an operator before “'+tokens[cursor]+'”.');
  return evaluate;
}
