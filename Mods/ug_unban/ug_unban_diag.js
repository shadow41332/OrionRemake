'use strict';
(function () {
  var TAG = '[NM-DIAG]';

  console.log(TAG + ' ============ UG DIAGNOSTIC SCAN ============');

  // 1. List ALL loaded modules to find OVR library name
  console.log(TAG + ' --- LOADED MODULES ---');
  var mods = Process.enumerateModules();
  for (var i = 0; i < mods.length; i++) {
    var n = mods[i].name.toLowerCase();
    if (n.indexOf('ovr') !== -1 || n.indexOf('oculus') !== -1 || n.indexOf('meta') !== -1 ||
        n.indexOf('platform') !== -1 || n.indexOf('il2cpp') !== -1 || n.indexOf('unity') !== -1 ||
        n.indexOf('ssl') !== -1 || n.indexOf('silver') !== -1 || n.indexOf('ban') !== -1 ||
        n.indexOf('auth') !== -1 || n.indexOf('net') !== -1 || n.indexOf('grpc') !== -1 ||
        n.indexOf('photon') !== -1 || n.indexOf('vivox') !== -1 || n.indexOf('nakama') !== -1 ||
        n.indexOf('playfab') !== -1 || n.indexOf('firebase') !== -1 || n.indexOf('gms') !== -1) {
      console.log(TAG + '   MOD: ' + mods[i].name + ' (' + mods[i].base + ', ' + mods[i].size + ')');
    }
  }

  // 2. Check IL2CPP API availability
  console.log(TAG + ' --- IL2CPP API CHECK ---');
  var il2cppApis = [
    'il2cpp_domain_get', 'il2cpp_domain_get_assemblies',
    'il2cpp_assembly_get_image', 'il2cpp_image_get_class_count',
    'il2cpp_image_get_class', 'il2cpp_class_get_name',
    'il2cpp_class_get_namespace', 'il2cpp_class_get_methods',
    'il2cpp_method_get_name', 'il2cpp_compile_method',
    'il2cpp_thread_attach', 'il2cpp_thread_current',
    'il2cpp_init', 'il2cpp_runtime_invoke',
    'il2cpp_string_new', 'il2cpp_resolve_icall'
  ];
  for (var i = 0; i < il2cppApis.length; i++) {
    var addr = Module.findExportByName('libil2cpp.so', il2cppApis[i]);
    console.log(TAG + '   ' + il2cppApis[i] + ': ' + (addr ? addr : 'MISSING'));
  }

  // 3. Try il2cpp_domain_get and see what it returns
  console.log(TAG + ' --- IL2CPP DOMAIN TEST ---');
  var dgAddr = Module.findExportByName('libil2cpp.so', 'il2cpp_domain_get');
  if (dgAddr) {
    var fnDG = new NativeFunction(dgAddr, 'pointer', []);
    var domain = fnDG();
    console.log(TAG + '   domain: ' + domain + ' (isNull: ' + domain.isNull() + ')');

    if (!domain.isNull()) {
      var dgaAddr = Module.findExportByName('libil2cpp.so', 'il2cpp_domain_get_assemblies');
      if (dgaAddr) {
        var sizePtr = Memory.alloc(4);
        var fnDGA = new NativeFunction(dgaAddr, 'pointer', ['pointer', 'pointer']);
        var asms = fnDGA(domain, sizePtr);
        var count = sizePtr.readU32();
        console.log(TAG + '   assemblies ptr: ' + asms + ' (isNull: ' + asms.isNull() + ')');
        console.log(TAG + '   assembly count: ' + count);

        // Try thread attach first
        if (count === 0 || asms.isNull()) {
          console.log(TAG + '   Trying il2cpp_thread_attach...');
          var taAddr = Module.findExportByName('libil2cpp.so', 'il2cpp_thread_attach');
          if (taAddr) {
            var fnTA = new NativeFunction(taAddr, 'pointer', ['pointer']);
            fnTA(domain);
            console.log(TAG + '   Thread attached, retrying...');
            asms = fnDGA(domain, sizePtr);
            count = sizePtr.readU32();
            console.log(TAG + '   assemblies ptr: ' + asms + ' (isNull: ' + asms.isNull() + ')');
            console.log(TAG + '   assembly count: ' + count);
          }
        }

        if (count > 0 && !asms.isNull()) {
          var imgAddr = Module.findExportByName('libil2cpp.so', 'il2cpp_assembly_get_image');
          var icAddr = Module.findExportByName('libil2cpp.so', 'il2cpp_image_get_class_count');
          var igAddr = Module.findExportByName('libil2cpp.so', 'il2cpp_image_get_class');
          var cnAddr = Module.findExportByName('libil2cpp.so', 'il2cpp_class_get_name');
          var nsAddr = Module.findExportByName('libil2cpp.so', 'il2cpp_class_get_namespace');
          var cmAddr = Module.findExportByName('libil2cpp.so', 'il2cpp_class_get_methods');
          var mnAddr = Module.findExportByName('libil2cpp.so', 'il2cpp_method_get_name');

          if (imgAddr && icAddr && igAddr && cnAddr) {
            var fnImg = new NativeFunction(imgAddr, 'pointer', ['pointer']);
            var fnIC = new NativeFunction(icAddr, 'int', ['pointer']);
            var fnIG = new NativeFunction(igAddr, 'pointer', ['pointer', 'int']);
            var fnCN = new NativeFunction(cnAddr, 'pointer', ['pointer']);
            var fnNS = new NativeFunction(nsAddr, 'pointer', ['pointer']);
            var fnCM = cmAddr ? new NativeFunction(cmAddr, 'pointer', ['pointer', 'pointer']) : null;
            var fnMN = mnAddr ? new NativeFunction(mnAddr, 'pointer', ['pointer']) : null;

            console.log(TAG + ' --- SCANNING ' + count + ' ASSEMBLIES ---');
            var banPattern = /ban|block|suspend|kick|punish|restrict|penalty|violat|cheat|silver|codestage|detect|integrity|safety|security|blacklist|sanction|moderat|report|account.*status|player.*status|user.*status|auth|login|session|identity|device.*id|hardware|unique.*id|oculus|platform.*user|entitlement/i;

            for (var a = 0; a < count && a < 100; a++) {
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
                var ns = nsP && !nsP.isNull() ? nsP.readCString() : '';
                var full = (ns ? ns + '.' : '') + name;

                if (banPattern.test(full)) {
                  console.log(TAG + ' FOUND: ' + full);

                  // List methods
                  if (fnCM && fnMN) {
                    var iter = Memory.alloc(Process.pointerSize);
                    iter.writePointer(ptr(0));
                    var method;
                    var mc = 0;
                    while (!(method = fnCM(klass, iter)).isNull() && mc < 50) {
                      var mn = fnMN(method).readCString();
                      console.log(TAG + '   M: ' + name + '.' + mn);
                      mc++;
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  // 4. List ALL il2cpp exports that contain interesting keywords
  console.log(TAG + ' --- IL2CPP EXPORTS (ban/auth/user/device related) ---');
  var il2cpp = Process.findModuleByName('libil2cpp.so');
  if (il2cpp) {
    var exports = il2cpp.enumerateExports();
    for (var i = 0; i < exports.length; i++) {
      if (exports[i].name.match(/[Bb]an|[Bb]lock|[Ss]uspend|[Kk]ick|[Uu]ser.*[Ii][Dd]|[Dd]evice.*[Ii][Dd]|[Aa]uth|[Ll]ogin|[Oo]culus|[Pp]latform|[Ee]ntitlement|[Ss]ession|[Aa]ccount/)) {
        console.log(TAG + '   EXP: ' + exports[i].name + ' @ ' + exports[i].address);
      }
    }
  }

  // 5. Search ALL loaded modules for OVR functions
  console.log(TAG + ' --- OVR FUNCTION SEARCH (all modules) ---');
  for (var i = 0; i < mods.length; i++) {
    try {
      var exps = mods[i].enumerateExports();
      for (var j = 0; j < exps.length; j++) {
        if (exps[j].name.match(/^ovr_|^ovrp_|Oculus|Platform.*User|Platform.*Device|Platform.*Entitlement|Platform.*Auth/i)) {
          console.log(TAG + '   ' + mods[i].name + ': ' + exps[j].name);
        }
      }
    } catch (e) {}
  }

  console.log(TAG + ' ============ DIAGNOSTIC COMPLETE ============');
})();
