# Evidence for the vertex buffer padding pull request

This branch only hosts the files that the pull request links to. It is not meant to be merged.

## Pictures

- `fill-s24-vs-emulated-vs-correct.png`: a Cornerstone3D 6.0 test page (build of 15 Dec 2026) that draws a CT slice with two lung labelmaps. From the left: a real Galaxy S24 (Exynos 2400, Xclipse 940), desktop Chromium with the S24 rule emulated, desktop Chromium, and a real Pixel 9.
- `sagittal-s24-vs-emulated-vs-correct.png`: the same page in a sagittal view. Galaxy S24, desktop with the rule, desktop. The band reaches above the volume, so it comes from a full-screen pass (the copy quad of the translucent pass), not from the labelmap's own quad.
- `vtkjs-image-and-translucent-under-s24-rule.png`: vtk.js master alone. A `vtkImageMapper` slice of `Data/volume/headsq.vti`, then the same slice under a translucent sphere. Columns: plain, with the rule, and with the padding and the rule.

## Files

- `strideRoundedVertexFetch.js`: the rule as a wrapper of `WebGL2RenderingContext.prototype.drawArrays`. For an attribute at byte `offset` of a buffer of `size` bytes with `stride`, vertex `v` reads zeros when `v >= floor((size - offset) / stride)`.
- `testS24VertexRule.js`: the vitest browser probe that made the vtk.js picture and counted the pixels.
- `vertex-fetch-probe.html`: a page with no dependencies for a real device. It draws one quad in five buffer layouts and reports which ones come out wrong (layout A is the vtk.js layout, layout B adds 256 bytes of padding).
