"use strict";
const vscode=require("vscode");
const fs=require("fs"), os=require("os"), path=require("path");
const {formatCel,minify,tokenize,findCelBlocks,formatDocument}=require("./formatter");
const {getCompletions}=require("./completion");

const contexts=["thisDocument","thisForm","thisUser","thisFolder","utcTime","currentVersion"];
const functions=[
  ["format","Formats values using a format string. Confirm the exact signature and locale behavior against the ProjectWise version in use."],
  ["string","Converts a value to text when supported by the active ProjectWise CEL context."],
  ["int","Converts a value to an integer when supported."],
  ["double","Converts a value to a floating-point number when supported."],
  ["size","Returns the size of a supported string or collection."],
  ["contains","Tests whether a supported value contains another value."],
  ["startsWith","Tests a string prefix."], ["endsWith","Tests a string suffix."],
  ["matches","Tests a string against a regular expression when supported."]
];

function settings(){const c=vscode.workspace.getConfiguration("projectwiseCel");return {indentSize:c.get("indentSize",4),maxLineLength:c.get("maxLineLength",100),breakBeforeLogicalOperators:c.get("breakBeforeLogicalOperators",true)};}
function rangeForDocument(d){return new vscode.Range(d.positionAt(0),d.positionAt(d.getText().length));}
function registerFormatter(ctx){
  ctx.subscriptions.push(vscode.languages.registerDocumentFormattingEditProvider("projectwise-cel",{provideDocumentFormattingEdits(d){return [vscode.TextEdit.replace(rangeForDocument(d),formatDocument(d.getText(),settings()))];}}));
  ctx.subscriptions.push(vscode.languages.registerDocumentRangeFormattingEditProvider("projectwise-cel",{provideDocumentRangeFormattingEdits(d,r){return [vscode.TextEdit.replace(r,formatDocument(d.getText(r),settings()))];}}));
}
// True when the position is inside an @"..."@ / @'...'@ CEL block, or the document has no such block (pure CEL file).
function isInsideCelBlock(document,position){
  const blocks=findCelBlocks(document.getText());
  if(!blocks.length)return true;
  const offset=document.offsetAt(position);
  return blocks.some(b=>offset>=b.contentStart&&offset<=b.contentEnd);
}
// Counts '?'/':' tokens that belong to ternary expressions, skipping ':' used as map-literal key:value separators ({'k':v}).
function countTernaryOperators(text){
  const stack=[];let q=0,col=0;
  for(const t of tokenize(text)){
    if(t.type==="punct"){
      if(t.value==="{")stack.push({bracket:"{",awaitingKey:true});
      else if(t.value==="("||t.value==="[")stack.push({bracket:t.value,awaitingKey:false});
      else if(t.value==="}"||t.value===")"||t.value==="]")stack.pop();
      else if(t.value===","){const top=stack[stack.length-1];if(top&&top.bracket==="{")top.awaitingKey=true;}
      continue;
    }
    if(t.type!=="op")continue;
    if(t.value==="?"){q++;continue;}
    if(t.value===":"){
      const top=stack[stack.length-1];
      if(top&&top.bracket==="{"&&top.awaitingKey){top.awaitingKey=false;continue;}
      col++;
    }
  }
  return [q,col];
}
function validateCelSlice(text,base,document,ds){
  const stack=[]; let i=0, quote=null, quoteStart=0;
  while(i<text.length){const c=text[i],n=text[i+1];
    if(quote){if(c==="\\"){i+=2;continue;}if(c===quote)quote=null;i++;continue;}
    if(c==='"'||c==="'"){quote=c;quoteStart=i;i++;continue;}
    if(c==='/'&&n==='/'){i=text.indexOf("\n",i);if(i<0)break;continue;}
    if(c==='/'&&n==='*'){const e=text.indexOf("*/",i+2);if(e<0){ds.push(new vscode.Diagnostic(new vscode.Range(document.positionAt(base+i),document.positionAt(base+text.length)),"Comentário de bloco não terminado.",vscode.DiagnosticSeverity.Error));break;}i=e+2;continue;}
    if("([{".includes(c))stack.push([c,i]);
    if(")]}".includes(c)){const expected={")":"(","]":"[","}":"{"}[c],last=stack.pop();if(!last||last[0]!==expected)ds.push(new vscode.Diagnostic(new vscode.Range(document.positionAt(base+i),document.positionAt(base+i+1)),`Delimitador '${c}' sem abertura correspondente.`,vscode.DiagnosticSeverity.Error));}
    i++;
  }
  if(quote)ds.push(new vscode.Diagnostic(new vscode.Range(document.positionAt(base+quoteStart),document.positionAt(base+text.length)),"String não terminada.",vscode.DiagnosticSeverity.Error));
  for(const [c,p] of stack)ds.push(new vscode.Diagnostic(new vscode.Range(document.positionAt(base+p),document.positionAt(base+p+1)),`Delimitador '${c}' não foi fechado.`,vscode.DiagnosticSeverity.Error));
  const [q,col]=countTernaryOperators(text);
  if(q!==col)ds.push(new vscode.Diagnostic(new vscode.Range(document.positionAt(base),document.positionAt(base+text.length)),`Operador ternário incompleto: ${q} '?' e ${col} ':'.`,vscode.DiagnosticSeverity.Warning));
}
function validate(document,collection){
  if(document.languageId!=="projectwise-cel"||!vscode.workspace.getConfiguration("projectwiseCel").get("diagnostics",true)){collection.delete(document.uri);return;}
  const text=document.getText(), ds=[], blocks=findCelBlocks(text);
  if(blocks.length){for(const b of blocks)validateCelSlice(text.slice(b.contentStart,b.contentEnd),b.contentStart,document,ds);}
  else{validateCelSlice(text,0,document,ds);}
  collection.set(document.uri,ds);
}
function runInPowerShell(selectionOnly=false){
  const e=vscode.window.activeTextEditor; if(!e)return;
  let terminal=vscode.window.terminals.find(t=>t.name==="ProjectWise CEL");
  if(!terminal)terminal=vscode.window.createTerminal({name:"ProjectWise CEL",shellPath:"powershell.exe"});
  terminal.show();
  if(selectionOnly&&!e.selection.isEmpty){
    const text=e.document.getText(e.selection).replace(/'@/g,"'@ "); // evita fechar o here-string prematuramente
    terminal.sendText(`$exp = @'\n${text}\n'@\nInvoke-PWCelExpression $exp`);
    return;
  }
  // powershell.exe -File exige extensão .ps1, então copiamos o conteúdo para um .ps1 temporário antes de executar.
  const run=()=>{
    const tmp=path.join(os.tmpdir(),`pwcel-${Date.now()}.ps1`);
    fs.writeFileSync(tmp,"\uFEFF"+e.document.getText(),"utf8"); // BOM garante leitura correta em Windows PowerShell 5.1
    terminal.sendText(`powershell.exe -File "${tmp}"`);
  };
  if(e.document.isDirty)e.document.save().then(run); else run();
}
function activate(context){
  registerFormatter(context); const diagnostics=vscode.languages.createDiagnosticCollection("projectwise-cel"); context.subscriptions.push(diagnostics);
  vscode.workspace.textDocuments.forEach(d=>validate(d,diagnostics));
  context.subscriptions.push(vscode.workspace.onDidOpenTextDocument(d=>validate(d,diagnostics)),vscode.workspace.onDidChangeTextDocument(e=>validate(e.document,diagnostics)),vscode.workspace.onDidCloseTextDocument(d=>diagnostics.delete(d.uri)));
  const completionProvider={provideCompletionItems(d,p){
    const profile=vscode.workspace.getConfiguration("projectwiseCel").get("contextProfile","document");
    const entries=getCompletions(d.getText(),d.languageId,d.offsetAt(p),profile);
    if(!entries)return;
    const kinds={variable:vscode.CompletionItemKind.Variable,module:vscode.CompletionItemKind.Module,property:vscode.CompletionItemKind.Property,method:vscode.CompletionItemKind.Method,function:vscode.CompletionItemKind.Function};
    return entries.map(entry=>{const item=new vscode.CompletionItem(entry.label,kinds[entry.kind]||vscode.CompletionItemKind.Text);item.detail=entry.detail;if(entry.insertText)item.insertText=new vscode.SnippetString(entry.insertText);return item;});
  }};
  for(const language of ["projectwise-cel","powershell"])context.subscriptions.push(vscode.languages.registerCompletionItemProvider(language,completionProvider,"."));
  context.subscriptions.push(vscode.languages.registerHoverProvider("projectwise-cel",{provideHover(d,p){if(!isInsideCelBlock(d,p))return;const r=d.getWordRangeAtPosition(p);if(!r)return;const w=d.getText(r),f=functions.find(x=>x[0]===w);if(f)return new vscode.Hover(new vscode.MarkdownString(`**${w}**\n\n${f[1]}`),r);if(contexts.includes(w))return new vscode.Hover(new vscode.MarkdownString(`**${w}**\n\nContexto do ProjectWise CEL. A disponibilidade das propriedades depende do local onde a expressão é executada.`),r);}}));
  const edit=(selectionOnly=false)=>{const e=vscode.window.activeTextEditor;if(!e)return;const r=selectionOnly&&!e.selection.isEmpty?e.selection:rangeForDocument(e.document);return e.edit(b=>b.replace(r,formatDocument(e.document.getText(r),settings())));};
  context.subscriptions.push(vscode.commands.registerCommand("projectwiseCel.formatDocument",()=>edit(false)),vscode.commands.registerCommand("projectwiseCel.formatSelection",()=>edit(true)),vscode.commands.registerCommand("projectwiseCel.minify",()=>{const e=vscode.window.activeTextEditor;if(!e)return;const r=e.selection.isEmpty?rangeForDocument(e.document):e.selection;return e.edit(b=>b.replace(r,minify(e.document.getText(r))));}),vscode.commands.registerCommand("projectwiseCel.copySingleLine",async()=>{const e=vscode.window.activeTextEditor;if(!e)return;const r=e.selection.isEmpty?rangeForDocument(e.document):e.selection;await vscode.env.clipboard.writeText(minify(e.document.getText(r)));vscode.window.setStatusBarMessage("ProjectWise CEL copiado como uma única linha.",2500);}),vscode.commands.registerCommand("projectwiseCel.runInPowerShell",()=>runInPowerShell(false)));
}
function deactivate(){}
module.exports={activate,deactivate};
