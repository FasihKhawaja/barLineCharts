"use strict";

import powerbi from "powerbi-visuals-api";
import { FormattingSettingsService } from "powerbi-visuals-utils-formattingmodel";
import "./../style/visual.less";

import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;
import IVisual = powerbi.extensibility.visual.IVisual;
import ISelectionId = powerbi.visuals.ISelectionId;
import ISelectionManager = powerbi.extensibility.ISelectionManager;

import { VisualFormattingSettingsModel } from "./settings";
import * as d3 from "d3";

export class Visual implements IVisual {
  private svg: d3.Selection<SVGElement, unknown, null, undefined>;
  private chart: d3.Selection<SVGGElement, unknown, null, undefined>;
  private xAxisGroup: d3.Selection<SVGGElement, unknown, null, undefined>;
  private yAxisGroup: d3.Selection<SVGGElement, unknown, null, undefined>;
  private selectionManager: ISelectionManager;
  private host: powerbi.extensibility.visual.IVisualHost;
  private formattingSettings: VisualFormattingSettingsModel;
  private formattingSettingsService: FormattingSettingsService;

  constructor(options: VisualConstructorOptions) {
    this.host = options.host;
    this.selectionManager = this.host.createSelectionManager();
    this.formattingSettingsService = new FormattingSettingsService();

    this.svg = d3.select(options.element).append("svg").attr("width", options.element.clientWidth).attr("height", options.element.clientHeight);
    this.chart = this.svg.append("g").classed("chart", true);
    this.xAxisGroup = this.svg.append("g").classed("x-axis", true);
    this.yAxisGroup = this.svg.append("g").classed("y-axis", true);
  }

  public update(options: VisualUpdateOptions) {
    this.formattingSettings = this.formattingSettingsService.populateFormattingSettingsModel(VisualFormattingSettingsModel, options.dataViews[0]);

    const { width, height } = options.viewport;
    const margin = { top: 30, right: 20, bottom: 50, left: 60 };
    const chartWidth = width - margin.left - margin.right;
    const chartHeight = height - margin.top - margin.bottom;

    this.setupSvg(width, height, margin);

    const dataPoints = this.getDataPoints(options);
    if (!dataPoints) return;

    const { xScale, yScale } = this.createScales(dataPoints, chartWidth, chartHeight);
    this.renderAxes(xScale, yScale, margin, chartWidth, chartHeight);
    this.renderBars(dataPoints, xScale, yScale, chartHeight);
    this.renderLabels(dataPoints, xScale, yScale);
    this.setupBackgroundClick();
  }

  private setupSvg(width: number, height: number, margin: {top: number, right: number, bottom: number, left: number}) {
    this.svg.attr("width", width).attr("height", height);
    this.chart.attr("transform", `translate(${margin.left},${margin.top})`);
  }

  private getDataPoints(options: VisualUpdateOptions) {
    const categorical = options.dataViews[0]?.categorical;
    if (!categorical || !categorical.categories.length || !categorical.values.length) {
      this.svg.selectAll("*").remove();
      return null;
    }

    const categories = categorical.categories[0];
    const values = categorical.values[0];

    return categories.values.map((cat, idx) => ({
      category: String(cat),
      value: Number(values.values[idx]),
      selectionId: this.host.createSelectionIdBuilder().withCategory(categories, idx).createSelectionId(),
    }));
  }

  private createScales(dataPoints: any[], chartWidth: number, chartHeight: number) {
    const maxValue = d3.max(dataPoints, (d) => d.value)!;

    const xScale = d3
      .scaleBand()
      .domain(dataPoints.map((d) => d.category))
      .range([0, chartWidth])
      .padding(0.2);

    const yScale = d3
      .scaleLinear()
      .domain([0, maxValue])
      .nice()
      .range([chartHeight, 0]);

    return { xScale, yScale };
  }

  private renderAxes(xScale: any, yScale: any, margin: any, chartWidth: number, chartHeight: number) {
    const showX = this.formattingSettings.xAxis.show.value;
    const xAxis = d3.axisBottom(xScale);

    this.xAxisGroup
      .attr("transform", `translate(${margin.left}, ${margin.top + chartHeight})`)
      .call(showX ? xAxis : () => {})
      .selectAll("text")
      .style("fill", this.formattingSettings.xAxis.color.value.value)
      .style("font-size", `${this.formattingSettings.xAxis.fontSize.value}px`)
      .attr("text-anchor", "middle");

    this.xAxisGroup.style("display", showX ? "block" : "none");

    const showY = this.formattingSettings.yAxis.show.value;
    const yAxis = d3.axisLeft(yScale).ticks(5).tickFormat(d3.format(this.formattingSettings.yAxis.tickFormat.value));

    this.yAxisGroup
      .attr("transform", `translate(${margin.left}, ${margin.top})`)
      .call(showY ? yAxis : () => {})
      .selectAll("text")
      .style("fill", this.formattingSettings.yAxis.color.value.value)
      .style("font-size", `${this.formattingSettings.yAxis.fontSize.value}px`);

    this.yAxisGroup.style("display", showY ? "block" : "none");
  }

  private renderBars(dataPoints: any[], xScale: any, yScale: any, chartHeight: number) {
    const bars = this.chart.selectAll<SVGRectElement, any>("rect.bar").data(dataPoints, (d) => d.category);

    bars
      .join(
        (enter) => {
          const rect = enter.append("rect").classed("bar", true);
          rect.append("title");
          return rect;
        },
        (update) => update,
        (exit) => exit.remove()
      )
      .attr("x", (d) => xScale(d.category)!)
      .attr("y", (d) => yScale(d.value))
      .attr("width", xScale.bandwidth())
      .attr("height", (d) => chartHeight - yScale(d.value) - 5)
      .attr("fill", this.formattingSettings.barColorCard.defaultColo.value.value)
      .each(function (d) {
        d3.select(this).select("title").text(`${d.category}: ${d.value}`);
      })
      .on("click", (event, d) => {
        this.selectionManager.select(d.selectionId, (event as MouseEvent).ctrlKey).then((ids: ISelectionId[]) => {
          bars.attr("fill-opacity", (dp: any) => (ids.length === 0 ? 1 : ids.some((sel) => sel.equals(dp.selectionId)) ? 1 : 0.3));
        });
        event.stopPropagation();
      });
  }

  private renderLabels(dataPoints: any[], xScale: any, yScale: any) {
    if (this.formattingSettings.labelSettingsCard.show.value) {
      const labels = this.chart.selectAll<SVGTextElement, any>("text.label").data(dataPoints, (d) => d.category);

      labels
        .join(
          (enter) => enter.append("text").classed("label", true),
          (update) => update,
          (exit) => exit.remove()
        )
        .attr("x", (d) => xScale(d.category)! + xScale.bandwidth() / 2)
        .attr("y", (d) => Math.max(yScale(d.value) - 5, 10))
        .attr("text-anchor", "middle")
        .style("fill", this.formattingSettings.labelSettingsCard.color.value.value)
        .style("font-size", `${this.formattingSettings.labelSettingsCard.fontSize.value}px`)
        .text((d) => d.value);
    } else {
      this.chart.selectAll("text.label").remove();
    }
  }

  private setupBackgroundClick() {
    this.svg.on("click", () => {
      this.selectionManager.clear().then(() => {
        this.chart.selectAll("rect.bar").attr("fill-opacity", 1);
      });
    });
  }

  public getFormattingModel(): powerbi.visuals.FormattingModel {
    return this.formattingSettingsService.buildFormattingModel(this.formattingSettings);
  }
}
