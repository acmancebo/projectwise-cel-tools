"use strict";

const test=require("node:test");
const assert=require("node:assert/strict");
const {getCompletions}=require("../src/completion");

function suggestions(text,needle,languageId="powershell",profile="document"){
  const offset=text.indexOf(needle)+needle.length;
  return getCompletions(text,languageId,offset,profile);
}

test("suggests FormFields inside a CEL here-string passed to Invoke-PWCelExpression",()=>{
  const text=[
    '$exp = @"',
    'thisForm.',
    '"@',
    "Invoke-PWCelExpression $exp -DocumentGUID 'guid' -FormFields @{Title1 = 'A'; Title2 = 'B'}"
  ].join("\n");
  const result=suggestions(text,"thisForm.");
  assert.deepEqual(result.map(item=>item.label),["Title1","Title2"]);
});

test("does not offer CEL completions outside a recognized PowerShell CEL block",()=>{
  const text=[
    '$note = @"',
    'plain PowerShell string',
    '"@',
    '$exp = @"',
    'thisForm.',
    '"@',
    'Invoke-PWCelExpression $exp -DocumentGUID "guid"'
  ].join("\n");
  const outsideOffset=text.indexOf("plain PowerShell string")+"plain PowerShell string".length;
  assert.equal(getCompletions(text,"powershell",outsideOffset),null);
});

test("suggests typed nested ProjectWise object members",()=>{
  const text='thisDocument.createdBy.';
  const result=suggestions(text,"thisDocument.createdBy.","projectwise-cel");
  assert.deepEqual(result.map(item=>item.label),["name","description","email"]);
});

test("limits standalone CEL variables to the selected context profile",()=>{
  const result=getCompletions("","projectwise-cel",0,"workArea");
  assert.deepEqual(result.filter(item=>item.kind==="variable").map(item=>item.label),["thisForm","thisUser","utcTime"]);
  assert.deepEqual(result.filter(item=>item.kind==="module").map(item=>item.label),["lib"]);
});

test("suggests only referenced library expressions in the current namespace",()=>{
  const text="lib.company.titleblock.stamp({'x': 1})";
  const result=suggestions(text,"lib.company.","projectwise-cel");
  assert.deepEqual(result.map(item=>item.label),["titleblock.stamp"]);
});