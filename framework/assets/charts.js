const style = getComputedStyle(document.documentElement);
mermaid.initialize({startOnLoad:true,securityLevel:'strict',theme:'base',themeVariables:{
  primaryColor:style.getPropertyValue('--soft').trim(),
  primaryTextColor:style.getPropertyValue('--ink').trim(),
  primaryBorderColor:style.getPropertyValue('--line').trim(),
  lineColor:style.getPropertyValue('--muted').trim(),
  fontFamily:style.getPropertyValue('--font').trim(),
}});
