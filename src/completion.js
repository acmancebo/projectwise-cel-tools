"use strict";

const {findCelBlocks}=require("./formatter");

const profiles={
  document:{thisDocument:"Document",thisFolder:"Folder",thisForm:"Form",thisUser:"User",utcTime:"Timestamp",lib:"Library"},
  workArea:{thisForm:"Form",thisUser:"User",utcTime:"Timestamp",lib:"Library"},
  version:{currentVersion:"String",thisDocument:"Document",thisFolder:"Folder",utcTime:"Timestamp",lib:"Library"},
  all:{currentVersion:"String",thisDocument:"Document",thisFolder:"Folder",thisForm:"Form",thisUser:"User",utcTime:"Timestamp",lib:"Library"},
  contextless:{lib:"Library"}
};

const property=(label,type,detail)=>({label,type,kind:"property",detail});
const method=(label,type,insertText,detail)=>({label,type,kind:"method",insertText,detail});
const globalFunction=(label,insertText,detail)=>({label,kind:"function",insertText,detail});
const methods=(names,type)=>names.map(name=>method(name,type,`${name}($0)`,`${name}() - CEL ${type.toLowerCase()} method`));
const typedMethods=entries=>entries.map(([name,type])=>method(name,type,`${name}($0)`,`${name}() method`));

const types={
  Document:[
    property("guid","String","Document GUID."),property("name","String","Document name."),property("description","String","Document description."),
    property("file","File","Associated file."),property("version","String","Document version label."),property("versionSeq","Number","Document version sequence."),
    property("workflow","Workflow","Assigned workflow."),property("state","State","Current workflow state."),property("createdBy","User","User who created the document."),
    property("createdOn","Timestamp","Creation timestamp in UTC."),property("updatedBy","User","User who last updated the document."),
    property("updatedOn","Timestamp","Last update timestamp in UTC."),property("application","Application","Associated application."),
    method("getPWLink","String","getPWLink($0)","Returns the ProjectWise link."),method("getHttpLink","String","getHttpLink($0)","Returns the web link."),
    method("hasVersions","Boolean","hasVersions()","Checks whether the document has versions."),method("getVersionStrings","ListString","getVersionStrings()","Returns accessible version labels.")
  ],
  File:[property("name","String","File name."),property("size","Number","File size in bytes."),property("updatedBy","User","User who last updated the file."),property("updatedOn","Timestamp","File update timestamp in UTC.")],
  Folder:[
    property("guid","String","Folder GUID."),property("name","String","Folder name."),property("description","String","Folder description."),
    property("workflow","Workflow","Assigned workflow."),property("environment","Environment","Associated environment."),property("updatedBy","User","Last updating user."),
    property("updatedOn","Timestamp","Last update timestamp in UTC."),property("createdBy","User","Creating user."),property("createdOn","Timestamp","Creation timestamp in UTC."),
    property("isWorkArea","Boolean","Whether this folder is a work area."),method("getWorkArea","WorkArea","getWorkArea()","Returns a WorkArea or null."),
    method("getTopFolder","Folder","getTopFolder()","Returns the top-most folder."),method("getTopWorkArea","WorkArea","getTopWorkArea()","Returns the top-most work area or null."),
    method("getOwnerWorkArea","WorkArea","getOwnerWorkArea($0)","Returns the nearest matching work area or null."),
    method("getRelativeFolder","Folder","getRelativeFolder($0)","Returns a parent or child folder, or null."),
    method("getFolderPath","ListFolder","getFolderPath($0)","Returns folders between this folder and another folder."),
    method("getPWLink","String","getPWLink($0)","Returns the ProjectWise link."),method("getHttpLink","String","getHttpLink($0)","Returns the web link.")
  ],
  WorkArea:[
    property("folder","Folder","Folder containing the work area."),property("type","String","Work area type."),property("properties","Map","Map of work area properties."),
    method("getWorkArea","WorkArea","getWorkArea()","Returns this work area."),method("getTopFolder","Folder","getTopFolder()","Returns the top-most folder."),
    method("getTopWorkArea","WorkArea","getTopWorkArea()","Returns the top-most work area or null."),method("getOwnerWorkArea","WorkArea","getOwnerWorkArea($0)","Returns the nearest matching work area or null."),
    method("getRelativeFolder","Folder","getRelativeFolder($0)","Returns a parent or child folder, or null."),method("getFolderPath","ListFolder","getFolderPath($0)","Returns a folder path.")
  ],
  User:[property("name","String","User name."),property("description","String","User description."),property("email","String","User email address.")],
  Workflow:[property("name","String","Workflow name."),property("description","String","Workflow description.")],
  State:[property("name","String","State name."),property("description","String","State description.")],
  Application:[property("name","String","Application name.")],
  Environment:[property("name","String","Environment name.")],
  Timestamp:[...typedMethods([...["getDate","getDayOfMonth","getDayOfWeek","getDayOfYear","getFullYear","getHours","getMilliseconds","getMinutes","getMonth","getSeconds"].map(name=>[name,"Number"]),["toUTC","Timestamp"]]),method("toLocalTime","LocalTime","toLocalTime($1)","Converts to a timezone-aware local time; pass an IANA timezone name.")],
  LocalTime:[property("secondsOffset","Number","Timezone offset in seconds."),...typedMethods([...["getDate","getDayOfMonth","getDayOfWeek","getDayOfYear","getFullYear","getHours","getMilliseconds","getMinutes","getMonth","getSeconds"].map(name=>[name,"Number"]),["toUTC","Timestamp"]]),method("toLocalTime","LocalTime","toLocalTime($1)","Converts to another IANA timezone.")],
  String:[
    ...typedMethods([["charAt","String"],["format","String"],["incrementAlphaVersion","String"],["indexOf","Number"],["lastIndexOf","Number"],["parse","ListLookupRow"],["parseRegex","ListLookupRow"],["replace","String"],["reverse","String"],["split","ListString"],["substring","String"],["toLower","String"],["toUpper","String"],["trim","String"],["takeLeft","String"],["takeRight","String"],["dropLeft","String"],["dropRight","String"],["toInt","Number"],["toFloat","Number"],["toJson","String"],["isInt","Boolean"],["isFloat","Boolean"],["isTimestamp","Boolean"],["size","Number"],["contains","Boolean"],["startsWith","Boolean"],["endsWith","Boolean"],["matches","Boolean"]])
  ],
  ListString:[...typedMethods([["takeLeft","ListString"],["takeRight","ListString"],["dropLeft","ListString"],["dropRight","ListString"],["maxVersion","String"],["minVersion","String"],["maxVersionAlpha","String"],["minVersionAlpha","String"],["size","Number"],["all","Boolean"],["exists","Boolean"],["exists_one","Boolean"],["filter","ListString"],["map","ListString"]])],
  ListFolder:[...typedMethods([["takeLeft","ListFolder"],["takeRight","ListFolder"],["dropLeft","ListFolder"],["dropRight","ListFolder"],["size","Number"],["all","Boolean"],["exists","Boolean"],["exists_one","Boolean"],["filter","ListFolder"],["map","ListFolder"]])],
  Map:[property("size","Number","Number of entries in the map."),method("size","Number","size()","Number of entries in the map.")],
  Lookup:[
    ...["filterEquals","filterNotEquals","filterContains","filterNotContains","filterStartsWith","filterNotStartsWith","filterEndsWith","filterNotEndsWith","filterIn","filterNotIn","sort"].map(name=>method(name,"Lookup",`${name}($1, $2)`,`ProjectWise lookup method: ${name}.`)),
    method("select","ListLookupRows","select($0)","Returns a list of lookup rows with value and description."),method("selectOne","String","selectOne($1)","Returns one lookup value; an overload accepts a fallback.")
  ],
  ListLookupRows:[...typedMethods([["takeLeft","ListLookupRows"],["takeRight","ListLookupRows"],["dropLeft","ListLookupRows"],["dropRight","ListLookupRows"],["filter","ListLookupRows"],["map","ListLookupRows"],["size","Number"],["all","Boolean"],["exists","Boolean"],["exists_one","Boolean"]])],
  ListMap:[...typedMethods([["takeLeft","ListMap"],["takeRight","ListMap"],["dropLeft","ListMap"],["dropRight","ListMap"],["filter","ListMap"],["map","ListMap"],["size","Number"],["all","Boolean"],["exists","Boolean"],["exists_one","Boolean"]])],
  Number:[...methods(["abs","ceiling","floor","sin","cos","tan","cot","asin","acos","atan","degrees","radians","exp","log","log10","sqrt","power","max","min"],"Number")],
  Boolean:[],Number:[]
};

const globalFunctions=[
  globalFunction("abs","abs($1)","Absolute value."),globalFunction("avg","avg($1)","Average of a numeric list."),
  globalFunction("bool","bool($1)","Boolean conversion."),globalFunction("bytes","bytes($1)","Bytes conversion."),globalFunction("ceiling","ceiling($1)","Round up."),
  globalFunction("double","double($1)","Double conversion."),globalFunction("duration","duration($1)","Create or convert a duration."),globalFunction("dyn","dyn($1)","Mark an expression dynamically typed."),
  globalFunction("getLookup","getLookup($1)","Get a ProjectWise lookup by name."),
  globalFunction("has","has($1.$2)","CEL presence macro."),globalFunction("int","int($1)","Integer conversion."),
  globalFunction("listLookups","listLookups()","List registered and built-in ProjectWise lookup names."),
  globalFunction("max","max($1)","Maximum value or list element."),globalFunction("maxVersion","maxVersion($1)","Highest version string in a list."),
  globalFunction("maxVersionAlpha","maxVersionAlpha($1, $2)","Highest alphabetic version in a list."),globalFunction("min","min($1)","Minimum value or list element."),
  globalFunction("minVersion","minVersion($1)","Lowest version string in a list."),globalFunction("minVersionAlpha","minVersionAlpha($1, $2)","Lowest alphabetic version in a list."),globalFunction("sum","sum($1)","Sum the values in a numeric list."),
  ...["acos","asin","atan","cos","cot","degrees","exp","floor","log","log10","power","radians","sin","size","sqrt","tan","timestamp","type","uint"].map(name=>globalFunction(name,`${name}($1)`,`CEL function: ${name}.`))
];

function escapeRegex(value){return value.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");}

function powerShellBlockInfo(text,block){
  const before=text.slice(Math.max(0,block.start-160),block.start);
  const assignment=/\$([A-Za-z_]\w*)\s*=\s*$/.exec(before);
  if(!assignment)return null;
  const variable=assignment[1];
  const commandIndex=text.search(/\bInvoke-PWCelExpression\b/i);
  if(commandIndex<0)return null;
  const command=text.slice(commandIndex,commandIndex+600);
  if(!new RegExp(`\\$${escapeRegex(variable)}\\b`,"i").test(command))return null;
  return {variable,command};
}

function getRelevantBlock(text,languageId,offset){
  const blocks=findCelBlocks(text);
  if(languageId==="projectwise-cel"){
    if(!blocks.length)return {block:null,info:null,isCel:true};
    const block=blocks.find(item=>offset>=item.contentStart&&offset<=item.contentEnd);
    return block?{block,info:null,isCel:true}:null;
  }
  if(languageId!=="powershell")return null;
  for(const block of blocks){
    const info=powerShellBlockInfo(text,block);
    if(info&&offset>=block.contentStart&&offset<=block.contentEnd)return {block,info,isCel:true};
  }
  return null;
}

function contextFor(languageId,info,configuredProfile){
  if(languageId==="powershell"){
    if(/(?:^|\s)-CurrentVersion\b/i.test(info.command))return "version";
    if(/(?:^|\s)-DocumentGUID\b/i.test(info.command))return "document";
    return "contextless";
  }
  return profiles[configuredProfile]?configuredProfile:"document";
}

function formFieldNames(text,block,info){
  const names=new Set();
  const celText=block?text.slice(block.contentStart,block.contentEnd):text;
  const fieldPattern=/\bthisForm\s*(?:\.\s*([A-Za-z_]\w*)|\[\s*['"]([^'"]+)['"]\s*\])/g;
  let match;
  while((match=fieldPattern.exec(celText)))names.add(match[1]||match[2]);
  if(info){
    const formFields=/-FormFields\s+@\{([^}]*)\}/i.exec(info.command);
    if(formFields){const keyPattern=/(?:^|[;\r\n])\s*([A-Za-z_]\w*)\s*=/g;while((match=keyPattern.exec(formFields[1])))names.add(match[1]);}
  }
  return [...names].sort((a,b)=>a.localeCompare(b));
}

function memberEntries(type,fieldNames){
  if(type==="Form")return fieldNames.map(name=>property(name,"Dynamic","ProjectWise form attribute; type depends on the datasource."));
  return types[type]||null;
}

function libraryEntries(text,prefix=""){
  const names=new Set();
  const pattern=/\blib\.([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\s*\(/g;
  let match;
  while((match=pattern.exec(text)))names.add(match[1]);
  return [...names].filter(name=>name.startsWith(prefix)).sort().map(name=>{
    const label=name.slice(prefix.length);
    return globalFunction(label,`${label}($0)`,"Library expression referenced in this document.");
  });
}

function resolveType(chain,profile,fieldNames){
  const segments=chain.match(/[A-Za-z_]\w*(?:\([^)]*\))?/g)||[];
  if(!segments.length)return null;
  let type=profile[segments[0]];
  if(!type)return null;
  for(const segment of segments.slice(1)){
    const name=/^([A-Za-z_]\w*)/.exec(segment)?.[1];
    const entries=memberEntries(type,fieldNames);
    const member=entries&&entries.find(entry=>entry.label===name);
    if(!member)return null;
    type=member.type;
  }
  return type;
}

function getCompletions(text,languageId,offset,configuredProfile="document"){
  const target=getRelevantBlock(text,languageId,offset);
  if(!target)return null;
  const profileName=contextFor(languageId,target.info,configuredProfile);
  const profile=profiles[profileName];
  const fieldNames=formFieldNames(text,target.block,target.info);
  const prefix=text.slice(0,offset);
  const receiver=/((?:thisDocument|thisFolder|thisUser|thisForm|currentVersion|utcTime|lib)(?:\.[A-Za-z_]\w*(?:\([^()]*\))?)*)\.$/.exec(prefix);
  if(receiver){
    if(receiver[1]==="lib")return libraryEntries(text);
    if(receiver[1].startsWith("lib."))return libraryEntries(text,receiver[1].slice(4)+".");
    const type=resolveType(receiver[1],profile,fieldNames);
    return type?memberEntries(type,fieldNames)||[]:[];
  }
  const variables=Object.entries(profile).map(([label,type])=>({label,kind:type==="Library"?"module":"variable",detail:type==="Library"?"ProjectWise CEL library namespace.":`ProjectWise CEL context variable (${type}).`}));
  return [...variables,...new Map(globalFunctions.map(entry=>[entry.label,entry])).values()];
}

module.exports={getCompletions};