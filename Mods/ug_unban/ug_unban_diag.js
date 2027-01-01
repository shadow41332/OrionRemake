'use strict';
(function () {
  var lines = [];
  function log(s) { lines.push(s); console.log(s); }
  function flush() {
    try {
      var f = new File('/data/adb/ug_unban/diag.log', 'w');
      f.write(lines.join('\n') + '\n');
      f.flush(); f.close();
    } catch (e) { console.log('FLUSH ERR: ' + e.message); }
  }

  log('[DIAG] ============ UG DIAGNOSTIC ============');

  // 1. List interesting loaded modules
  log('[DIAG] --- MODULES ---');
  var mods = Process.enumerateModules();
  for (var i = 0; i < mods.length; i++) {
    var n = mods[i].name.toLowerCase();
    if (n.indexOf('ovr') !== -1 || n.indexOf('oculus') !== -1 || n.indexOf('platform') !== -1 ||
        n.indexOf('il2cpp') !== -1 || n.indexOf('unity') !== -1 || n.indexOf('ssl') !== -1 ||
        n.indexOf('silver') !== -1 || n.indexOf('ban') !== -1 || n.indexOf('auth') !== -1 ||
        n.indexOf('photon') !== -1 || n.indexOf('vivox') !== -1 || n.indexOf('nakama') !== -1 ||
        n.indexOf('playfab') !== -1 || n.indexOf('firebase') !== -1 || n.indexOf('meta') !== -1 ||
        n.indexOf('grpc') !== -1 || n.indexOf('net') !== -1 || n.indexOf('openxr') !== -1) {
      log('  ' + mods[i].name + ' (' + mods[i].size + ')');
    }
  }

  // 2. IL2CPP API check
  log('[DIAG] --- IL2CPP ---');
  var apis = ['il2cpp_domain_get', 'il2cpp_domain_get_assemblies', 'il2cpp_thread_attach',
    'il2cpp_assembly_get_image', 'il2cpp_image_get_class_count', 'il2cpp_image_get_class',
    'il2cpp_class_get_name', 'il2cpp_class_get_namespace', 'il2cpp_class_get_methods',
    'il2cpp_method_get_name', 'il2cpp_compile_method', 'il2cpp_string_new'];
  for (var i = 0; i < apis.length; i++) {
    var a = Module.findExportByName('libil2cpp.so', apis[i]);
    log('  ' + apis[i] + ': ' + (a ? 'OK' : 'MISSING'));
  }

  // 3. Try domain + thread attach + assemblies
  log('[DIAG] --- DOMAIN TEST ---');
  var dgA = Module.findExportByName('libil2cpp.so', 'il2cpp_domain_get');
  var dgaA = Module.findExportByName('libil2cpp.so', 'il2cpp_domain_get_assemblies');
  var taA = Module.findExportByName('libil2cpp.so', 'il2cpp_thread_attach');

  if (dgA && dgaA) {
    var fnDG = new NativeFunction(dgA, 'pointer', []);
    var fnDGA = new NativeFunction(dgaA, 'pointer', ['pointer', 'pointer']);
    var domain = fnDG();
    log('  domain: ' + domain + ' null=' + domain.isNull());

    // Thread attach FIRST
    if (taA && !domain.isNull()) {
      var fnTA = new NativeFunction(taA, 'pointer', ['pointer']);
      fnTA(domain);
      log('  thread attached');
    }

    if (!domain.isNull()) {
      var sp = Memory.alloc(4);
      var asms = fnDGA(domain, sp);
      var count = sp.readU32();
      log('  assemblies: ' + count + ' ptr=' + asms + ' null=' + asms.isNull());

      if (count > 0 && !asms.isNull()) {
        var fnImg = new NativeFunction(Module.findExportByName('libil2cpp.so', 'il2cpp_assembly_get_image'), 'pointer', ['pointer']);
        var fnIC = new NativeFunction(Module.findExportByName('libil2cpp.so', 'il2cpp_image_get_class_count'), 'int', ['pointer']);
        var fnIG = new NativeFunction(Module.findExportByName('libil2cpp.so', 'il2cpp_image_get_class'), 'pointer', ['pointer', 'int']);
        var fnCN = new NativeFunction(Module.findExportByName('libil2cpp.so', 'il2cpp_class_get_name'), 'pointer', ['pointer']);
        var fnNS = new NativeFunction(Module.findExportByName('libil2cpp.so', 'il2cpp_class_get_namespace'), 'pointer', ['pointer']);
        var fnCM = new NativeFunction(Module.findExportByName('libil2cpp.so', 'il2cpp_class_get_methods'), 'pointer', ['pointer', 'pointer']);
        var fnMN = new NativeFunction(Module.findExportByName('libil2cpp.so', 'il2cpp_method_get_name'), 'pointer', ['pointer']);

        log('[DIAG] --- CLASS SCAN ---');
        var banRe = /ban|block|suspend|kick|punish|restrict|penalty|violat|cheat|silver|codestage|detect|integrity|safety|security|blacklist|sanction|moderat|report|account.*status|player.*status|auth|login|session|identity|device.*id|hardware.*id|unique.*id|oculus|entitlement|photon|lobby|matchmak/i;
        var total = 0;

        for (var a = 0; a < count; a++) {
          var asm = asms.add(a * Process.pointerSize).readPointer();
          if (asm.isNull()) continue;
          var img = fnImg(asm);
          if (img.isNull()) continue;
          var cc = fnIC(img);

          for (var c = 0; c < cc; c++) {
            var klass = fnIG(img, c);
            if (klass.isNull()) continue;
            var np = fnCN(klass);
            if (np.isNull()) continue;
            var name = np.readCString();
            var nsP = fnNS(klass);
            var ns = (nsP && !nsP.isNull()) ? nsP.readCString() : '';
            var full = (ns ? ns + '.' : '') + name;

            if (!banRe.test(full)) continue;
            total++;
            log('  CLASS: ' + full);

            // List methods (max 30 per class)
            var iter = Memory.alloc(Process.pointerSize);
            iter.writePointer(ptr(0));
            var m; var mc = 0;
            while (!(m = fnCM(klass, iter)).isNull() && mc < 30) {
              log('    M: ' + fnMN(m).readCString());
              mc++;
            }
          }
        }
        log('[DIAG] Total matching classes: ' + total);
      }
    }
  }

  // 4. Search ALL modules for ovr_ functions
  log('[DIAG] --- OVR SEARCH ---');
  for (var i = 0; i < mods.length; i++) {
    try {
      var exps = mods[i].enumerateExports();
      for (var j = 0; j < exps.length; j++) {
        if (exps[j].name.match(/^ovr_|^ovrp_|Oculus.*Platform|Platform.*User|Platform.*Device/i)) {
          log('  ' + mods[i].name + ': ' + exps[j].name);
        }
      }
    } catch (e) {}
  }

  // 5. Check il2cpp exports for ban keywords
  log('[DIAG] --- IL2CPP BAN EXPORTS ---');
  var il2 = Process.findModuleByName('libil2cpp.so');
  if (il2) {
    var exps = il2.enumerateExports();
    for (var i = 0; i < exps.length; i++) {
      if (exps[i].name.match(/[Bb]an|[Bb]lock|[Ss]uspend|[Kk]ick|[Dd]evice.*[Ii][Dd]|[Oo]culus|[Ee]ntitlement|[Aa]ccount/)) {
        log('  ' + exps[i].name);
      }
    }
  }

  log('[DIAG] ============ DONE ============');
  flush();
})();
